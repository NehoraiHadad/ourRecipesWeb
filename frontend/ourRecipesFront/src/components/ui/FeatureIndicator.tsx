'use client'

import { useFeatureAnnouncement } from '@/context/FeatureAnnouncementContext';
import { cn } from '@/utils/cn';

interface FeatureIndicatorProps {
  featureId: string;
  className?: string;
  children: React.ReactNode;
  onClick?: () => void;
}

export function FeatureIndicator({ featureId, className, children, onClick }: FeatureIndicatorProps) {
  const { hasSeenFeature, showFeature } = useFeatureAnnouncement();
  const hasNotSeen = !hasSeenFeature(featureId);

  const handleFirstUse = () => {
    onClick?.();
    if (!hasNotSeen) return;

    const features = {
      'recipe-optimizer': {
        title: 'תכנון הבישול',
        description: 'אפשר לבדוק אילו שלבים ניתן לבצע במקביל ולחזור לסדר המקורי בכל עת.'
      },
      'advanced-search': {
        title: 'חיפוש מתקדם',
        description: 'אפשר לסנן לפי זמן הכנה, רמת קושי ומרכיבים שתרצו לכלול או להשמיט.'
      },
      'ai-recipe': {
        title: 'הצעה למתכון',
        description: 'בדקו את המצרכים והכמויות לפני השמירה, במיוחד במקרה של רגישות למזון.'
      },
      'font-selection': {
        title: 'העדפות קריאה',
        description: 'בחרו כתב שנוח לכם לקרוא. הבחירה תישמר בדפדפן הזה.'
      }
    };

    const feature = features[featureId as keyof typeof features];
    if (feature) {
      showFeature({
        id: featureId,
        ...feature
      });
    }
  };

  // Keep the same wrapper when the hint is dismissed so the control keeps its focus and state.
  return (
    <div className="relative inline-flex items-center" onClickCapture={handleFirstUse}>
      {children}
      {hasNotSeen && (
        <span aria-hidden="true" className={cn(
          'absolute top-0 right-0 pointer-events-none w-2 h-2 rounded-full bg-primary-900 ring-2 ring-white',
          className
        )} />
      )}
    </div>
  );
}
