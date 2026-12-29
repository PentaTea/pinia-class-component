import { debounce } from 'lodash-es'
import { perInstance } from 'pinia-class-component/actions'

/** Wait for a quiet interval, with a three-interval limit during continuous input. */
export function settled(ms: number) {
  return perInstance((run, { onDispose }) => {
    const schedule = debounce(run, ms, { maxWait: 3 * ms })
    onDispose(schedule.cancel)
    return schedule
  })
}
