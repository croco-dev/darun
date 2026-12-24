/** Call before removing a list item, so keyboard focus moves to a neighbouring item's button instead of being lost. */
export function focusAdjacentItem(removeButton: HTMLElement) {
  const item = removeButton.closest('li');
  const neighbour = [item?.nextElementSibling, item?.previousElementSibling]
    .map(sibling => sibling?.querySelector('button'))
    .find(button => button);
  neighbour?.focus();
}
