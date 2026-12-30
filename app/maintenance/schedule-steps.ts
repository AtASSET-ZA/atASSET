import type {ScheduleRouting} from '../../lib/schedule-routing';

export type ManagerSlide = 'Manager' | 'Assign to' | 'Contact method' | 'Dealer' | 'Email reminder';

/** Job PINs are opt-in for new, delegated jobs. Existing PINs stay in Manage. */
export function canOfferJobPin(creating:boolean, routing?:ScheduleRouting) {
  return creating && !!routing && (routing.manager !== 'team' || routing.email === 'custom');
}

export function scheduleSlides(workspace:boolean, routing?:ScheduleRouting, creating=true, hasPin=false, teamMember=false) {
  const assignment: (ManagerSlide | 'Assignment')[] = [];
  if (workspace) {
    assignment.push('Assignment');
  } else {
    assignment.push('Manager');
    if (!routing || routing.manager==='team') {
      if (teamMember) assignment.push('Assign to');
    } else {
      assignment.push('Contact method');
      if (routing.manager==='dealer') assignment.push('Dealer');
    }
    assignment.push('Email reminder');
  }
  const pin = !workspace && hasPin && canOfferJobPin(creating,routing) ? ['Your temporary PIN'] as const : [];
  return ['Due', 'Reminder', 'Repeat', ...assignment, ...pin, 'Notes'] as const;
}
