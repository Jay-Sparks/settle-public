import React from 'react';
import type { DateTimePickerEvent } from '@react-native-community/datetimepicker';

type Props = {
  value: Date;
  minimumDate?: Date;
  maximumDate?: Date;
  onChange: (event: DateTimePickerEvent, date?: Date) => void;
};

function isoDay(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Small browser equivalent for the one date control used by Strategy. */
export default function StrategyDatePicker({ value, minimumDate, maximumDate, onChange }: Props) {
  return React.createElement('input', {
    type: 'date',
    value: isoDay(value),
    min: minimumDate ? isoDay(minimumDate) : undefined,
    max: maximumDate ? isoDay(maximumDate) : undefined,
    'aria-label': 'Overpayment start date',
    style: {
      width: '100%',
      boxSizing: 'border-box',
      minHeight: 44,
      padding: '10px 12px',
      border: '1px solid #d7dcd7',
      borderRadius: 10,
      background: '#fff',
      font: 'inherit',
    },
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      const next = new Date(`${event.target.value}T12:00:00`);
      if (!Number.isNaN(next.getTime())) {
        onChange({ type: 'set', nativeEvent: { timestamp: next.getTime(), utcOffset: 0 } }, next);
      }
    },
  });
}
