'use client';

import type { InputHTMLAttributes } from 'react';
import {formatCurrencyInput, normalizeCurrencyInput} from '../lib/grouped-currency';
export {formatCurrencyInput, normalizeCurrencyInput, parseCurrencyInput} from '../lib/grouped-currency';

type GroupedCurrencyInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'type' | 'value'> & {
  value: string | number | null | undefined;
  onValueChange: (value: string) => void;
};

export default function GroupedCurrencyInput({ value, onValueChange, ...props }: GroupedCurrencyInputProps) {
  function update(input: HTMLInputElement, text: string, pasted = false) {
    const amount = normalizeCurrencyInput(text);
    const tooLong = amount !== null && input.maxLength >= 0 && formatCurrencyInput(amount).length > input.maxLength;
    if (amount === null || (pasted && (!amount || amount === '.')) || tooLong) {
      input.setCustomValidity(tooLong ? 'Amount is too long.' : 'Check the amount. Use a format like R 115 000.55.');
      input.reportValidity();
      return;
    }
    input.setCustomValidity('');
    onValueChange(amount);
  }

  return (
    <input
      {...props}
      type="text"
      inputMode="decimal"
      value={formatCurrencyInput(value)}
      onChange={event => {
        // While typing, grouping spaces still reflect the previous value.
        update(event.currentTarget, event.currentTarget.value.replace(/[ \u00a0\u202f]/g, ''));
      }}
      onPaste={event => {
        props.onPaste?.(event);
        const input = event.currentTarget;
        if (event.defaultPrevented || input.readOnly) return;
        // Inspect the entire pasted value before the browser clips it to maxLength.
        event.preventDefault();
        const before = input.value.slice(0, input.selectionStart ?? 0).replace(/\s/g, '');
        const after = input.value.slice(input.selectionEnd ?? input.value.length).replace(/\s/g, '');
        update(input, before + event.clipboardData.getData('text/plain').trim() + after, true);
      }}
    />
  );
}
