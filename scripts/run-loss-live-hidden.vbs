' Lancador oculto da API de Perdas ao Vivo.
' Chama o PowerShell com janela escondida (estilo 0) para nao piscar na tela.
' O caminho do .ps1 e derivado da pasta deste .vbs (WScript.ScriptFullName),
' para nao depender do encoding do arquivo no acento de "gestao".
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
ps1 = scriptDir & "\run-loss-live.ps1"
sh.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -File """ & ps1 & """", 0, True
