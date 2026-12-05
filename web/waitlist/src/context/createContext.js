import { renderChildren } from '../jsx/jsx-runtime.js'

const contextRegistry = new Map()
let contextCounter = 0

export function createContext(defaultValue) {
  const id = `shuriko_ctx_${++contextCounter}`
  contextRegistry.set(id, [defaultValue])

  function Provider({ value, children }) {
    const stack = contextRegistry.get(id) || [defaultValue]
    stack.push(value !== undefined ? value : defaultValue)
    try {
      return {
        __html: renderChildren(children),
      }
    } finally {
      stack.pop()
    }
  }

  return {
    id,
    defaultValue,
    Provider,
  }
}

export function useContext(context) {
  const stack = contextRegistry.get(context.id)
  if (!stack || stack.length === 0) {
    return context.defaultValue
  }
  return stack[stack.length - 1]
}
