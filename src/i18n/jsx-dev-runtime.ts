import * as R from 'react/jsx-dev-runtime'
import { translate } from './translate'

export const Fragment = R.Fragment
export const jsxDEV = (type: any, props: any, key: any, isStatic: boolean, source?: any, self?: any) =>
  R.jsxDEV(type, translate(type, props), key, isStatic, source, self)
