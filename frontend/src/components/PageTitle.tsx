import { useEffect } from 'react'
import { useLocation } from 'react-router'
import { getPageTitle } from '../lib/pageTitle'

export function PageTitle() {
  const { pathname, search } = useLocation()

  useEffect(() => {
    document.title = getPageTitle(pathname, search)
  }, [pathname, search])

  return null
}
