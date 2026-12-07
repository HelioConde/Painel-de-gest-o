import { CircleCheck, ClipboardCheck, ClipboardPen, DatabaseZap } from 'lucide-react'
import { useMemo } from 'react'
import { groupByDay } from '../utils/activityTimeline'

const ICON = {
  sync: DatabaseZap,
  'plan-created': ClipboardPen,
  'plan-updated': ClipboardCheck,
}

const time = (d) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

// Lista vertical agrupada por dia. Os eventos vêm de utils/activityTimeline.
export default function ActivityTimeline({ events = [], emptyMessage = 'Nenhuma atividade registrada.' }) {
  const groups = useMemo(() => groupByDay(events), [events])
  if (!events.length) return <p className="manager-empty">{emptyMessage}</p>
  return (
    <div className="activity-timeline">
      {groups.map((group) => (
        <section key={group.key} className="activity-day" aria-label={group.label}>
          <h3>{group.label}</h3>
          <ol>
            {group.events.map((event) => {
              const Icon = event.tone === 'done' ? CircleCheck : ICON[event.kind] || DatabaseZap
              return (
                <li key={event.id} className={`activity-event activity-event--${event.tone}`}>
                  <span className="activity-dot" aria-hidden="true">
                    <Icon size={14} />
                  </span>
                  <div className="activity-body">
                    <strong>{event.title}</strong>
                    {event.detail ? <span>{event.detail}</span> : null}
                  </div>
                  <time dateTime={event.at.toISOString()}>{time(event.at)}</time>
                </li>
              )
            })}
          </ol>
        </section>
      ))}
    </div>
  )
}
