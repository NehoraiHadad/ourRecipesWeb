'use client';

import React from 'react';
import MenuGenerator from '@/components/MenuGenerator';

export default function NewMenuPage() {
  return (
    <div className="h-full overflow-y-auto bg-[#fcfbf8]">
      <div className="py-4 px-3 sm:py-8 sm:px-4">
        <MenuGenerator />
      </div>
    </div>
  );
}
