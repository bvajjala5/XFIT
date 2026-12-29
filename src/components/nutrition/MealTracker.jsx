import React, { useState, useEffect } from 'react'
import { useAuth } from '@/lib/AuthContext'
import { db } from '@/lib/firestore'
import { collection, writeBatch, getDocs, query, orderBy, deleteDoc, doc } from 'firebase/firestore/lite'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import GlassCard from '@/components/shared/GlassCard'
import { Button } from '@/components/ui/button'
import { motion, AnimatePresence } from 'framer-motion'
import { Plus, Trash2, ChevronDown, Apple, Star, Sunrise, Sun, Moon } from 'lucide-react'
import FoodPicker from '@/components/nutrition/FoodPicker'
import { localDateStr } from '@/lib/utils'
import { foodSourceLabel } from '@/lib/foodCorrections'
import { track } from '@/lib/usageAnalytics'
import { toast } from 'sonner'
import { noteActivityCompleted } from '@/lib/firstRun'

const MEAL_TYPES = ['Breakfast', 'Lunch', 'Dinner', 'Snack']

// Turn the friendly source badge into a small analytics bucket. No food names,
// nutrition numbers or brand text are ever recorded.
function foodSourceBucket(food) {
  const label = foodSourceLabel(food).toLowerCase()
  if (label.includes('usda')) return 'usda'
  if (label.includes('open food')) return 'online'
  if (label.includes('your meal')) return 'meal'
  if (label.includes('your food')) return 'custom'
  return 'builtin'
}

function getGoals() {
  try {
    const stored = localStorage.getItem('xfit_nutrition_goals');
    if (stored) return JSON.parse(stored);
  } catch {}
  return { calories: 2000, protein: 150, carbs: 250, fat: 65 };
}

function MacroBar({ label, value, goal, color }) {
  const pct = Math.min((value / goal) * 100, 100)
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-semibold">{Math.round(value)}<span className="text-muted-foreground">/{goal}g</span></span>
      </div>
      <div className="h-2 bg-secondary rounded-full overflow-hidden">
        <div className={`h-full ${color} rounded-full transition-all duration-500`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

export default function MealTracker({ userId }) {
  const [GOALS, setGOALS] = useState(getGoals)

  useEffect(() => {
    const handler = () => setGOALS(getGoals())
    window.addEventListener('storage', handler)
    return () => window.removeEventListener('storage', handler)
  }, [])
  const [modalOpen, setModalOpen] = useState(false)
  const [pickerMeal, setPickerMeal] = useState(null)
  const [expandedMeal, setExpandedMeal] = useState(null)
  const queryClient = useQueryClient()
  const dateKey = localDateStr()

  const { data: foodLogs = [], isError, refetch } = useQuery({
    queryKey: ['food-logs', userId, dateKey],
    queryFn: async () => {
      if (!userId) return []
      const q = query(collection(db,'users',userId,'foodLogs',dateKey,'entries'), orderBy('loggedAt'))
      const snap = await getDocs(q)
      return snap.docs.map(d => ({ docId: d.id, ...d.data() }))
    },
    enabled: !!userId
  })

  const [quick, setQuick] = useState(null)
  const [busy, setBusy] = useState(false)
  const { userData, updateUserData } = useAuth()
  const favorites = Array.isArray(userData?.favorite_foods) ? userData.favorite_foods : []
  const keyFor = food => JSON.stringify([food.name, food.brand, food.grams, food.mealType, food.calories])
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  const previous = localDateStr(yesterday)
  const yesterdayLogs = useQuery({
    queryKey: ['food-logs', userId, previous],
    enabled: quick === 'Yesterday' && !!userId,
    queryFn: async () => {
      const snap = await getDocs(query(collection(db,'users',userId,'foodLogs',previous,'entries'), orderBy('loggedAt')))
      return snap.docs.map(d => ({ ...d.data(), docId: d.id }))
    },
  })

  async function toggleFavorite(food) {
    const match = item => keyFor(item) === keyFor(food)
    const exists = favorites.some(match)
    if (!exists && favorites.length >= 20) return toast('Remove a favorite before adding another.')
    setBusy(true)
    try {
      const entry = { ...food }
      delete entry.docId
      delete entry.loggedAt
      const next = exists ? favorites.filter(item => !match(item)) : [...favorites, entry]
      await updateUserData({ favorite_foods: next })
      toast.success(exists ? 'Removed from favorites' : 'Added to favorites')
    } catch { toast.error('Couldn’t update favorites. Try again.') }
    finally { setBusy(false) }
  }

  function refreshMeals() {
    for (const key of ['food-logs', 'goal-context', 'quest-meals']) {
      queryClient.invalidateQueries({ queryKey: [key, userId] })
    }
  }

  async function addFood(food) {
    if (busy) return
    setBusy(true)
    try {
      const entry = { ...food, loggedAt: new Date().toISOString() }
      delete entry.docId
      const day = doc(db, 'users', userId, 'foodLogs', dateKey)
      const batch = writeBatch(db)
      batch.set(day, { date: dateKey }, { merge: true })
      const ref = doc(collection(day, 'entries'))
      batch.set(ref, entry)
      await batch.commit()
      track('food_logged', { source: foodSourceBucket(food) })
      noteActivityCompleted(userId, 'meal')
      window.dispatchEvent(new Event('xfit-goals-changed'))
      refreshMeals()
      setQuick(null)
      setExpandedMeal(entry.mealType)
      toast.success(`${food.name.slice(0,30)} added`, {
        action: { label: 'Undo', onClick: async () => {
          try { await deleteDoc(ref); refreshMeals() }
          catch { toast.error('Couldn’t undo. Remove the item in your food log.') }
        } },
      })
    } catch { toast.error('Failed to add food') }
    finally { setBusy(false) }
  }

  async function deleteFood(docId) {
    try {
      await deleteDoc(doc(db,'users',userId,'foodLogs',dateKey,'entries',docId))
      refreshMeals()
    } catch { toast.error('Failed to remove') }
  }

  if (isError && !foodLogs.length) return (
    <GlassCard role="alert" className="p-4 text-sm">
      Could not load meals. <Button variant="ghost" onClick={() => refetch()}>Try again</Button>
    </GlassCard>
  )

  const totals = foodLogs.reduce((acc,f) => ({
    calories: acc.calories+(f.calories||0),
    protein:  acc.protein +(f.protein||0),
    carbs:    acc.carbs   +(f.carbs||0),
    fat:      acc.fat     +(f.fat||0),
  }), { calories:0, protein:0, carbs:0, fat:0 })

  const calLeft = GOALS.calories - totals.calories
  const calPct  = Math.min((totals.calories/GOALS.calories)*100, 100)
  const byMeal  = MEAL_TYPES.reduce((acc,m) => { acc[m]=foodLogs.filter(f=>f.mealType===m); return acc }, {})

  return (
    <div className="space-y-5">
      {/* Daily calorie ring */}
      <GlassCard className="flex items-center gap-5">
        <div className="relative w-24 h-24 shrink-0">
          <svg viewBox="0 0 100 100" className="w-24 h-24 -rotate-90">
            <circle cx="50" cy="50" r="42" fill="none" stroke="hsl(var(--secondary))" strokeWidth="10"/>
            <circle cx="50" cy="50" r="42" fill="none"
              stroke={calLeft<0?'#f87171':'#f97316'} strokeWidth="10" strokeLinecap="round"
              strokeDasharray={2*Math.PI*42}
              strokeDashoffset={2*Math.PI*42*(1-calPct/100)}
              style={{transition:'stroke-dashoffset 1s ease'}}/>
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className={`text-lg font-black leading-none ${calLeft<0?'text-red-400':'text-orange-400'}`}>{Math.abs(calLeft)}</span>
            <span className="text-[9px] text-muted-foreground leading-tight">{calLeft<0?'over':'left'}</span>
          </div>
        </div>
        <div className="flex-1 space-y-2.5">
          <div className="flex justify-between items-baseline">
            <span className="text-sm font-bold">Today's Calories</span>
            <span className="text-xs text-muted-foreground">{Math.round(totals.calories)} / {GOALS.calories}</span>
          </div>
          <MacroBar label="Protein" value={totals.protein} goal={GOALS.protein} color="bg-blue-400"/>
          <MacroBar label="Carbs"   value={totals.carbs}   goal={GOALS.carbs}   color="bg-yellow-400"/>
          <MacroBar label="Fat"     value={totals.fat}     goal={GOALS.fat}     color="bg-pink-400"/>
        </div>
      </GlassCard>

      <Button data-tour="add-food-btn" onClick={() => { setPickerMeal(null); setModalOpen(true) }} className="w-full h-12 rounded-xl gap-2 text-base">
        <Plus className="w-5 h-5"/> Log Food
      </Button>

      <div className="flex gap-2">
        {['Favorites','Yesterday'].map(label => <button key={label} aria-expanded={quick === label}
          onClick={() => setQuick(quick === label ? null : label)} className="min-h-11 flex-1 rounded-xl bg-secondary/60 text-sm font-semibold">
          {label}
        </button>)}
      </div>
      {quick && <GlassCard className="space-y-2 text-sm">
        <p className="font-bold">Add to today’s log</p>
        {quick === 'Yesterday' && (yesterdayLogs.isError
          ? <button onClick={() => yesterdayLogs.refetch()}>Couldn’t load meals. Try again</button>
          : yesterdayLogs.isLoading ? <p role="status">Loading meals…</p>
          : !yesterdayLogs.data?.length && <p>No meals logged yesterday.</p>)}
        {quick === 'Favorites' && !favorites.length && <p>Tap the star beside a logged food to save it here.</p>}
        {(quick === 'Favorites' ? favorites : yesterdayLogs.data || []).map((food,i) =>
          <div key={i} className="flex gap-2">
            <button disabled={busy} onClick={() => addFood(food)} className="min-h-11 flex-1 min-w-0 text-left">
              <span className="block truncate font-semibold">+ {food.name}</span>
              <span className="text-xs text-muted-foreground">{food.mealType} · {food.grams}g</span>
            </button>
            {quick === 'Favorites' && <button className="min-h-11 min-w-11" aria-label={`Unfavorite ${food.name}`} disabled={busy} onClick={() => toggleFavorite(food)}>★</button>}
          </div>)}
      </GlassCard>}

      <div className="space-y-3">
        {MEAL_TYPES.map(meal => {
          const items = byMeal[meal]
          const mealCals = items.reduce((s,f) => s+(f.calories||0),0)
          const isExpanded = expandedMeal===meal
          const icons = {Breakfast:Sunrise,Lunch:Sun,Dinner:Moon,Snack:Apple}
          return (
            <GlassCard key={meal} className="space-y-2">
              <button className="w-full flex items-center justify-between" onClick={() => setExpandedMeal(isExpanded?null:meal)}>
                <div className="flex items-center gap-2">
                  {React.createElement(icons[meal], { className: "w-5 h-5 text-muted-foreground" })}
                  <span className="font-semibold">{meal}</span>
                  {items.length>0 && <span className="text-xs text-muted-foreground">({items.length})</span>}
                </div>
                <div className="flex items-center gap-2">
                  {mealCals>0 && <span className="text-sm font-bold text-orange-400">{mealCals} kcal</span>}
                  <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${isExpanded?'rotate-180':''}`}/>
                </div>
              </button>
              <AnimatePresence>
                {isExpanded && (
                  <motion.div initial={{height:0,opacity:0}} animate={{height:'auto',opacity:1}} exit={{height:0,opacity:0}} className="overflow-hidden space-y-2">
                    {items.length===0 && <p className="text-xs text-muted-foreground text-center py-3">Nothing logged yet</p>}
                    {items.map(food => (
                      <div key={food.docId} className="flex items-center gap-3 bg-secondary/30 rounded-xl px-3 py-2">
                        <button className="grid min-h-11 w-9 place-items-center text-accent-ink shrink-0" disabled={busy}
                          aria-label={`Favorite ${food.name}`} aria-pressed={favorites.some(f => keyFor(f) === keyFor(food))}
                          onClick={() => toggleFavorite(food)}>
                          <Star className="h-4 w-4" fill={favorites.some(f => keyFor(f) === keyFor(food)) ? 'currentColor' : 'none'}/>
                        </button>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold truncate">{food.name}</p>
                          <p className="text-[11px] text-muted-foreground">{food.grams}g · {foodSourceLabel(food)}{food.corrected ? ' · corrected' : ''} · P:{food.protein}g C:{food.carbs}g F:{food.fat}g</p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-sm font-bold text-orange-400">{food.calories}</p>
                          <p className="text-[10px] text-muted-foreground">kcal</p>
                        </div>
                        <button aria-label={`Remove ${food.name}`} onClick={() => deleteFood(food.docId)} className="grid min-h-11 w-9 place-items-center text-red-400 hover:text-red-300">
                          <Trash2 className="w-4 h-4"/>
                        </button>
                      </div>
                    ))}
                    <button onClick={() => { setPickerMeal(meal); setModalOpen(true) }}
                      className="w-full text-xs text-accent-ink flex items-center justify-center gap-1 py-2 hover:bg-primary/5 rounded-xl transition-all">
                      <Plus className="w-3.5 h-3.5"/> Add to {meal}
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </GlassCard>
          )
        })}
      </div>

      <FoodPicker open={modalOpen} onClose={() => setModalOpen(false)} onAdd={addFood} userId={userId} defaultMeal={pickerMeal}/>
    </div>
  )
}
