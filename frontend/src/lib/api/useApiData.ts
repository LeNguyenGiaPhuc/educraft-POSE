import { useEffect, useState } from 'react'
import { apiRequest } from './client'

export function useApiData<T>(path: string, refreshDelay?: (data: T) => number | null) {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    let timer: number | undefined
    setLoading(true)
    setError('')

    async function loadData(background = false) {
      try {
        const response = await apiRequest<T>(path)
        if (!active) return
        setData(response.data)
        const delay = refreshDelay?.(response.data)
        if (delay) timer = window.setTimeout(() => void loadData(true), delay)
      } catch (reason) {
        if (active && background) timer = window.setTimeout(() => void loadData(true), 8000)
        if (active && !background) setError(reason instanceof Error ? reason.message : 'Không tải được dữ liệu.')
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadData()
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [path, refreshDelay])

  return { data, loading, error }
}
