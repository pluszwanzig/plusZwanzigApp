import * as QuickActions from 'expo-quick-actions';

/** One dynamic quick action on the app icon; the route resolves the target when tapped. */
export async function registerQuickAction(title: string): Promise<void> {
  if (!(await QuickActions.isSupported())) return;
  await QuickActions.setItems([{ id: 'show-ticket', title, params: { href: '/control/last' } }]);
}
