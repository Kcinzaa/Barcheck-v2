import * as R from 'react/jsx-runtime'
import { translate } from './translate'

export const Fragment = R.Fragment
export const jsx = (type: any, props: any, key?: any) => R.jsx(type, translate(type, props), key)
export const jsxs = (type: any, props: any, key?: any) => R.jsxs(type, translate(type, props), key)
