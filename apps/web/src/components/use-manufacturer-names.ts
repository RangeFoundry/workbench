import { useEffect, useState } from 'react'
import { useOnSets } from '../lib/data-set-choice.ts'
import {
  fetchManufacturerNames,
  type ManufacturerNames,
  noManufacturerNames,
} from '../lib/manufacturers.ts'

/** Manufacturer names by id, empty until `GET /manufacturers` answers (once per page load and choice of data sets). */
export function useManufacturerNames(): ManufacturerNames {
  const [names, setNames] = useState(noManufacturerNames)
  const sets = useOnSets()
  useEffect(() => {
    let live = true
    fetchManufacturerNames().then(
      (n) => live && setNames(n),
      // without names the labels show the product names alone
      () => {},
    )
    return () => {
      live = false
    }
  }, [sets])
  return names
}
