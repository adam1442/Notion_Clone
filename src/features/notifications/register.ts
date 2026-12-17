import { toolWindows } from '@/shell/toolWindows';

toolWindows.register({
  id: 'notifications',
  title: 'Notifications',
  icon: 'bell',
  anchor: 'right',
  stripeGroup: 'top',
  defaultSize: 300,
  component: () => import('./NotificationsPanel'),
});
