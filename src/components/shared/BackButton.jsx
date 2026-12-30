import { useNavigate } from 'react-router-dom'
import { navigateBack } from '@/lib/navigateBack'

export default function BackButton({ fallback, children, className }) {
  const navigate = useNavigate()
  return (
    <button type="button" aria-label="Back" onClick={() => navigateBack(navigate, fallback)} className={className}>
      {children}
    </button>
  )
}
