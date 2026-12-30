import { recordMetric } from '@/lib/recordComparison'

export default function RecordInput({ name, unit, value, onValue, onUnit }) {
  const metric = recordMetric(name)
  const minutes = unit === 'min'
  const label = metric.fastest ? metric.label : minutes || unit === 'sec' ? 'Duration' : unit === 'reps' ? 'Repetitions' : 'Weight'
  const style = 'min-h-11 min-w-0 rounded-xl border border-border/40 bg-background px-3 py-2 text-sm focus:border-primary'
  return (
    <div className="space-y-1">
      <p className="text-xs text-muted-foreground">{label}{minutes && ' · minutes or mm:ss'}</p>
      <div className="flex gap-2">
        <input aria-label={label} type={minutes ? 'text' : 'number'} inputMode={minutes ? 'text' : 'decimal'}
          placeholder={minutes ? 'mm:ss' : label} value={value} onChange={e => onValue(e.target.value)} className={style + ' flex-1'} />
        <select aria-label="Record unit" value={unit} onChange={e => onUnit(e.target.value)} className={style}>
          {metric.units.map(option => <option key={option} value={option}>{option === 'min' ? 'Minutes' : option === 'sec' ? 'Seconds' : option}</option>)}
        </select>
      </div>
    </div>
  )
}
