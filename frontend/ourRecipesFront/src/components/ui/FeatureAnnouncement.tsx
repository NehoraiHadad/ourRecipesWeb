'use client'

import { useState, useEffect } from 'react';
interface FeatureAnnouncementProps {
  title: string;
  description: string;
  onClose: () => void;
}

export function FeatureAnnouncement({ title, description, onClose }: FeatureAnnouncementProps) {
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const timer = setTimeout(onClose, 7000);
    return () => clearTimeout(timer);
  }, [paused, onClose]);

  return (
    <aside role="status" className="surface-enter fixed z-[65] bottom-5 inset-x-4 sm:left-5 sm:right-auto max-w-sm rounded-2xl border border-primary-200 bg-white p-4 shadow-lg"
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      <button type="button" onClick={onClose} aria-label="סגירת הסבר"
        className="float-left w-10 h-10 rounded-full text-xl text-primary-900 hover:bg-primary-50">×</button>
      <p className="font-bold text-primary-900">{title}</p>
      <p className="mt-1 text-sm leading-relaxed text-secondary-800">{description}</p>
    </aside>
  );
}
