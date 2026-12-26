import React from 'react';

/** במכשיר ה-RTL מוגדר דרך I18nManager (lib/rtl.ts), ולכן אין צורך בעטיפה. */
export function RtlRoot({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
