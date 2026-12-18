import React from 'react';
import { pluralize } from '../utils/format';

export function ListItem({ text }) {
  return <li>{text}</li>;
}

export default function List({ items }) {
  const renderItem = (t) => <ListItem key={t} text={t} />;
  return <ul title={pluralize('item', items.length)}>{items.map(renderItem)}</ul>;
}
