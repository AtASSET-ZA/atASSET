import type {ScheduleRouting} from '../../lib/schedule-routing';

export type ManagerSlide = 'Manager' | 'Assign to' | 'Contact method' | 'Dealer' | 'Email reminder';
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
  const pin: ('Temporary PIN' | 'Your temporary PIN')[] = [];
  if (!workspace && creating && (hasPin || (routing && (routing.manager !== 'team' || routing.email === 'custom')))) {
    pin.push('Temporary PIN');
    if (hasPin) pin.push('Your temporary PIN');
  }
  return ['Due', 'Reminder', 'Repeat', ...assignment, ...pin, 'Notes'] as const;
}
