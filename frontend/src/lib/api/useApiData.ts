import { useEffect, useState } from 'react'
import { apiRequest } from './client'

export function useApiData<T>(path: string) {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')

    async function loadData() {
      try {
        const response = await apiRequest<T>(path)
        if (active) setData(response.data)
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : 'Không tải được dữ liệu.')
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadData()
    return () => { active = false }
  }, [path])

  return { data, loading, error }
}
