// @flow
import React from 'react'

type ButtonProps = {
  text: string | React.Node,
  className?: string,
  clickHandler: () => void,
  disabled: boolean,
  /** Set when the control should ignore clicks without the disabled attribute (so CSS animation still runs). */
  ariaDisabled?: boolean,
  /** Native tooltip (e.g. for icon-only or compact controls). */
  title?: string,
}

/**
 * A reusable button component.
 */
function Button(props: ButtonProps): React.Node {
  const { text, clickHandler, className, disabled, ariaDisabled, title } = props
  return (
    <button onClick={clickHandler} className={className} disabled={disabled} aria-disabled={ariaDisabled ? 'true' : 'false'} title={title}>
      {text}
    </button>
  )
}

export default Button
