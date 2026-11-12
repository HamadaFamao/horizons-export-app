export function staffRoleErrorMessage(error) {
  const message = typeof error === 'string' ? error : error?.message;
  if (message?.includes('staff_role_deferred_game_pending') || message?.includes('staff_role_deferred_paid_game_pending')) {
    return 'This member has an active game. Wait for the game to finish (and any paid participation to settle), then try assigning the Staff role again.';
  }
  return message;
}
