import React from 'react';
import { Card, Text } from '@/components/ui';

/** אתר לא יכול לעקוב אחרי מיקום ברקע, ולכן באתר מעדכנים ידנית. */
export function AutoPresenceSection() {
  return (
    <Card>
      <Text variant="small" muted>{'זיהוי אוטומטי עובד רק באפליקציה לאנדרואיד. כאן מעדכנים "בבית" או "בחוץ" במסך הבית.'}</Text>
    </Card>
  );
}
