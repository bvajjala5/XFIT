export function activeSeconds(accumulatedMs, since, now) {
  const current = since == null ? 0 : Math.max(0, now - since)
  return Math.floor((accumulatedMs + current) / 1000)
}

function haversine(a, b) {
  const R = 6371000
  const dLat = ((b[0] - a[0]) * Math.PI) / 180
  const dLon = ((b[1] - a[1]) * Math.PI) / 180
  const lat1 = (a[0] * Math.PI) / 180
  const lat2 = (b[0] * Math.PI) / 180
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(Math.max(0, 1 - x)))
}

// The first good fix of every watch anchors a new segment, including after pause.
export function trackFix(previous, fix, segmentStart, elapsed) {
  const { latitude, longitude, accuracy } = fix.coords
  const { timestamp } = fix
  if (![latitude, longitude, timestamp, accuracy].every(Number.isFinite)
    || Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || accuracy < 0 || accuracy > 60
    || (previous && timestamp <= previous.timestamp)) return null

  const pos = [latitude, longitude]
  if (segmentStart || !previous) {
    return { pos, timestamp, elapsed, segmentStart: true, meters: 0, pace: 0, accuracy }
  }
  const meters = haversine(previous.pos, pos)
  const seconds = (timestamp - previous.timestamp) / 1000
  const prevAccuracy = Number.isFinite(previous.accuracy) ? previous.accuracy : accuracy
  // Ignore movement inside the uncertainty of the fix: a stationary phone
  // jitters by a few metres per reading and would otherwise add up to a fake
  // distance. More accurate fixes use a tighter deadband.
  const deadband = Math.max(3, Math.min(10, Math.min(accuracy, prevAccuracy) * 0.5))
  const speed = meters / seconds
  // Anything slower than a very slow walk (~0.5 m/s) with a small step is
  // stationary GPS drift, not travel. Reject it instead of accumulating it.
  if (meters < deadband || speed < 0.5 || speed > 18 || (meters > 80 && speed > 12)) return null
  return { pos, timestamp, elapsed, meters, pace: 1000 / (60 * speed), accuracy }
}

export function paceFromWindow(points, windowMs = 20000) {
  const end = points.at(-1)
  let meters = 0
  let ms = 0
  for (let i = points.length - 1; i > 0 && !points[i].segmentStart; i--) {
    const age = end.timestamp - points[i - 1].timestamp
    if (age > windowMs) break
    ms = age
    meters += points[i].meters
  }
  if (ms < 5000 || meters < 5) return 0
  // A mostly stationary window can still collect a couple of small accepted
  // steps; treat sub-walking speed as no current pace.
  if (meters / (ms / 1000) < 0.5) return 0
  return ms / (60 * meters)
}

// Split times are cumulative active seconds. A delayed fix can cross multiple lines.
export function splitTimes(carry, meters, size, from, to) {
  const times = []
  if (size > 0 && meters > 0) {
    for (let at = size - carry; at <= meters; at += size) {
      times.push(Math.round(from + (to - from) * at / meters))
    }
  }
  return { times, remaining: carry + meters - times.length * size }
}
