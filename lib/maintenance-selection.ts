export const categories = {
  checked: { title: 'Checkup', tone: 'green', description: 'Inspect the asset’s condition.', icon: 'M9 5H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3 M9 3h6v4H9z M8 14l3 3 5-6' },
  serviced: { title: 'Service', tone: 'blue', description: 'Carry out routine servicing.', icon: 'M21 5.5 17 9l-2-2 3.5-4A6 6 0 0 0 11 10L3 18a2.12 2.12 0 0 0 3 3l8-8a6 6 0 0 0 7-7.5Z' },
  repaired: { title: 'Repairs', tone: 'amber', description: 'Fix faults or damage.', icon: 'm3 3 4 1 2 3-2 2-3-2z M8 8l4 4 M14 14l2-2 6 6-4 4-6-6z M10 14l-7 7 M13 9a5 5 0 0 1 6-6l-3 3 2 2 3-3a5 5 0 0 1-6 6' },
} as const;
export type ChecklistMode = keyof typeof categories;

export type TaskSelection = { mode: ChecklistMode; items: { id: string; label: string }[] };

export function selectedWork(selection: TaskSelection) {
  const problemRepair = selection.mode === 'repaired';
  return {
    maintenanceType: selection.mode === 'checked' ? 'checkup' as const : 'service' as const,
    problemRepair,
    title: problemRepair ? 'Repair' : '',
    notes: selection.items.map(item=>item.label).join('\n'),
  };
}
