"use client"

import * as React from "react"

type Toast = { id: number; title: string; description?: string }

type State = { toasts: Toast[] }

type Action =
  | { type: "add"; toast: Toast }
  | { type: "dismiss"; id: number }
  | { type: "clear" }

const LIMIT = 3
let counter = 0

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "add":
      return { toasts: [action.toast, ...state.toasts].slice(0, LIMIT) }
    case "dismiss":
      return { toasts: state.toasts.filter((t) => t.id !== action.id) }
    case "clear":
      return { toasts: [] }
    default:
      return state
  }
}

const listeners: Array<(state: State) => void> = []
let memoryState: State = { toasts: [] }

function dispatch(action: Action) {
  memoryState = reducer(memoryState, action)
  for (const listener of listeners) listener(memoryState)
}

export function toast(title: string, description?: string) {
  counter += 1
  const id = counter
  dispatch({ type: "add", toast: { id, title, description } })
  return { id, dismiss: () => dispatch({ type: "dismiss", id }) }
}

export function useToast() {
  const [state, setState] = React.useState<State>(memoryState)

  React.useEffect(() => {
    listeners.push(setState)
    return () => {
      const index = listeners.indexOf(setState)
      if (index > -1) listeners.splice(index, 1)
    }
  }, [])

  return {
    ...state,
    toast,
    dismiss: (id: number) => dispatch({ type: "dismiss", id }),
    clear: () => dispatch({ type: "clear" }),
  }
}
