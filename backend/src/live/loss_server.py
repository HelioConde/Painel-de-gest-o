"""Invólucro HTTP do endpoint ao vivo das Perdas (padrão de ``src/ai/server.py``).

Abre uma conexão Oracle somente-leitura por requisição, delega a validação e o
cálculo a :func:`src.live.loss_endpoint.handle_live_loss_request`, e responde
JSON. Pensado para ficar atrás do Tailscale Funnel, protegido por token.
"""
from __future__ import annotations

import json
import time
import urllib.error
import urllib.request
from datetime import UTC, datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Callable

from src.config.settings import Settings
from src.live.loss_endpoint import LiveLossError, handle_live_loss_request
from src.oracle.connection import oracle_run_query

_LOCAL_PREFIXES = ('http://127.0.0.1:', 'http://localhost:')

# Janela de cache do JWT validado: evita bater no Supabase a cada clique, mas
# curta o bastante para que logout/expiração sejam sentidos rápido.
_TOKEN_CACHE_TTL = 60.0


def make_supabase_token_verifier(
    supabase_url: str | None,
    anon_key: str | None,
    *,
    timeout: float = 8.0,
    urlopen: Callable[..., Any] = urllib.request.urlopen,
) -> Callable[[str], Any] | None:
    """Verificador de JWT reusando o login do painel.

    Devolve ``None`` quando o Supabase não está configurado (daí o handler
    responde AUTH_NOT_CONFIGURED/503). Caso contrário devolve ``verify(token)``
    que confirma a sessão em ``GET {url}/auth/v1/user`` (apikey = anon key,
    Authorization = Bearer do usuário): devolve o usuário em 200, ``None`` se
    inválido/expirado. Nada secreto trafega para o site — só o próprio login.
    """
    base = (supabase_url or '').rstrip('/')
    anon = (anon_key or '').strip().strip('"').strip("'")
    if not base or not anon:
        return None

    cache: dict[str, float] = {}

    def verify(token: str) -> Any:
        token = (token or '').strip()
        if not token:
            return None
        now = time.monotonic()
        hit = cache.get(token)
        if hit and hit > now:
            return True
        request = urllib.request.Request(
            f'{base}/auth/v1/user',
            headers={'apikey': anon, 'Authorization': f'Bearer {token}'},
            method='GET',
        )
        try:
            with urlopen(request, timeout=timeout) as response:
                ok = getattr(response, 'status', 200) == 200
                body = response.read() if ok else b''
        except urllib.error.HTTPError:
            return None
        except Exception:
            # Falha de rede com o Supabase: não autoriza (fail-closed).
            return None
        if not ok:
            return None
        # Expira a entrada um pouco antes do TTL cheio para não guardar sessão
        # morta por tempo demais.
        cache[token] = now + _TOKEN_CACHE_TTL
        try:
            return json.loads(body) or True
        except (json.JSONDecodeError, ValueError):
            return True

    return verify


def resolve_allowed_origin(request_origin: str, configured: str | None) -> str:
    """Decide o valor de Access-Control-Allow-Origin.

    Libera localhost (dev) e qualquer origem explicitamente configurada
    (``LOSS_LIVE_ALLOWED_ORIGINS``, vírgula-separado — o painel no GitHub Pages).
    Sem correspondência, ecoa a primeira origem configurada ou localhost.
    """
    allowed = [o.strip().rstrip('/') for o in (configured or '').split(',') if o.strip()]
    origin = (request_origin or '').rstrip('/')
    if origin and (origin.startswith(_LOCAL_PREFIXES) or origin in allowed):
        return origin
    return allowed[0] if allowed else 'http://127.0.0.1:5184'


def _response(handler: BaseHTTPRequestHandler, status: int, payload: dict[str, Any], allowed_origins: str | None) -> None:
    body = json.dumps(payload, ensure_ascii=False).encode('utf-8')
    handler.send_response(status)
    handler.send_header('Content-Type', 'application/json; charset=utf-8')
    handler.send_header('Access-Control-Allow-Origin', resolve_allowed_origin(handler.headers.get('Origin') or '', allowed_origins))
    handler.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization')
    handler.send_header('Access-Control-Allow-Methods', 'POST, GET, OPTIONS')
    handler.send_header('Content-Length', str(len(body)))
    handler.end_headers()
    handler.wfile.write(body)


def route_matches(path: str, name: str) -> bool:
    """Casa a rota pelo sufixo, tolerante ao prefixo que o Funnel possa (ou não) tirar.

    Ex.: name='live' casa '/api/perdas/live', '/perdas/api/perdas/live' e '/live'.
    """
    clean = (path or '').split('?', 1)[0].rstrip('/')
    return clean.endswith(f'/api/perdas/{name}') or clean.endswith(f'/{name}') or clean == f'/{name}'


def _bearer(handler: BaseHTTPRequestHandler) -> str | None:
    raw = handler.headers.get('Authorization') or ''
    if raw.lower().startswith('bearer '):
        return raw[7:].strip()
    return handler.headers.get('X-Loss-Live-Token') or None


def run_loss_live_server(
    settings: Settings | None = None,
    *,
    run_query_factory: Callable[..., Any] = oracle_run_query,
) -> None:
    settings = settings or Settings.from_environment()
    origins = settings.loss_live_allowed_origins
    verify_token = make_supabase_token_verifier(settings.supabase_url, settings.supabase_anon_key)

    class Handler(BaseHTTPRequestHandler):
        def do_OPTIONS(self) -> None:  # noqa: N802
            _response(self, 204, {}, origins)

        def do_GET(self) -> None:  # noqa: N802
            if route_matches(self.path, 'health'):
                _response(self, 200, {'configured': verify_token is not None}, origins)
            else:
                _response(self, 404, {'error': 'NOT_FOUND'}, origins)

        def do_POST(self) -> None:  # noqa: N802
            if not route_matches(self.path, 'live'):
                _response(self, 404, {'error': 'NOT_FOUND'}, origins)
                return
            try:
                size = int(self.headers.get('Content-Length') or 0)
                payload = json.loads(self.rfile.read(size).decode('utf-8')) if size else {}
                today = datetime.now(UTC).astimezone().date()
                with run_query_factory(settings) as run_query:
                    body = handle_live_loss_request(
                        payload, run_query,
                        verify_token=verify_token,
                        provided_token=_bearer(self),
                        today=today,
                    )
                _response(self, 200, body, origins)
            except LiveLossError as error:
                _response(self, error.status, {'error': error.code, 'message': str(error)}, origins)
            except (json.JSONDecodeError, ValueError):
                _response(self, 400, {'error': 'INVALID_REQUEST', 'message': 'Requisição inválida.'}, origins)
            except Exception:
                _response(self, 500, {'error': 'LIVE_UNAVAILABLE', 'message': 'Não foi possível calcular as perdas ao vivo agora.'}, origins)

        def log_message(self, format: str, *args: Any) -> None:
            return

    host, port = settings.loss_live_host, settings.loss_live_port
    print(f'API de Perdas ao vivo disponível em http://{host}:{port}')
    ThreadingHTTPServer((host, port), Handler).serve_forever()
