"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useAuthContext } from "@/context/AuthContext";
import { useNotification } from "@/context/NotificationContext";
import { authService } from "@/services/authService";
import styles from "@/components/discovery.module.css";
import GuestLogin from "../../../components/GuestLogin";
import TelegramLoginWidget from "../../../components/TelegramLoginWidget";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Typography } from "@/components/ui/Typography";
import  Modal  from "@/components/Modal";

const Page = () => {
  const [showTerms, setShowTerms] = useState(false);

  const router = useRouter();
  const { setAuthState } = useAuthContext();
  const { addNotification } = useNotification();
  const [pending, setPending] = useState<'guest' | 'telegram' | null>(null);
  const [failure, setFailure] = useState('');
  const signingIn = useRef(false);

  // A single in-flight login prevents two asynchronous callbacks from changing
  // accounts. A failed POST is only retried through an explicit user action.
  async function login(telegram?: Record<string, unknown>) {
    if (signingIn.current) return;
    signingIn.current = true;
    setPending(telegram ? 'telegram' : 'guest');
    setFailure('');
    try {
      const result = await authService.login(telegram ?? { guestName: 'Guest' });
      if (!result.login || !result.user) throw new Error('Missing login session');
      setAuthState({ isAuthenticated: true, canEdit: result.canEdit, isLoading: false, user: result.user, error: null });
      if (result.message) addNotification({ type: 'info', message: result.message });
      router.replace('/');
    } catch {
      signingIn.current = false;
      setPending(null);
      setFailure('הכניסה לא הושלמה. בדקו את החיבור ונסו שוב.');
    }
  }

  const termsContent = [
    {
      title: "שמחה ואושר במטבח",
      content: "אנו מאמינים שהמטבח הוא מקום של שמחה, יצירה ואהבה. כל מתכון הוא הזדמנות להביא אושר לשולחן המשפחתי ולחלוק רגעים מתוקים עם אהובינו. הבישול הוא לא רק על האוכל, אלא על החוויה המשותפת והזכרונות שנוצרים סביב השולחן.",
      icon: "💝"
    },
    {
      title: "בריאות ואיזון בחיים",
      content: "מזון הוא מקור החיים והאנרגיה שלנו. אנו מעודדים תזונה מאוזנת ובריאה, תוך שמירה על הנאה וטעם. זכרו שארוחה טובה היא כזו שמזינה גם את הגוף וגם את הנשמה. השתדלו לבחור חומרי גלם איכותיים ולהקפיד על מידתיות.",
      icon: "🌱"
    },
    {
      title: "קהילה וחיבורים",
      content: "המתכונים שלנו הם הגשר שמחבר בין אנשים, תרבויות ומסורות. שיתוף מתכון הוא מתנה של אהבה לקהילה. עודדו אחרים, תנו טיפים מניסיונכם, והיו חלק מקהילה תומכת ומעשירה. יחד אנחנו יוצרים מרחב של למידה והתפתחות.",
      icon: "🤝"
    },
    {
      title: "מסורת וחדשנות",
      content: "אנו מוקירים את המתכונים המשפחתיים שעוברים מדור לדור ובו זמנית מעודדים יצירתיות וחדשנות. כל מתכון הוא סיפור, וכל שינוי קטן יכול להפוך אותו לייחודי. שמרו על המקור אך אל תפחדו להוסיף את הטוויסט האישי שלכם.",
      icon: "👨‍👩‍👧‍👦"
    },
    {
      title: "כבוד והערכה",
      content: "נהגו בכבוד בכל מתכון ובכל יוצר. הכירו תודה למי שחלק את הידע שלו, ושמרו על זכויות היוצרים. זכרו שמאחורי כל מתכון עומד אדם שהשקיע מזמנו ומאהבתו כדי לשתף אותו עם אחרים.",
      icon: "🙏"
    },
    {
      title: "למידה וצמיחה",
      content: "המטבח הוא מקום נפלא ללמידה והתפתחות אישית. כל טעות היא הזדמנות לשיפור, וכל הצלחה היא סיבה לחגיגה. אל תפחדו להתנסות, לשאול שאלות, ולחלוק את הניסיון שלכם עם אחרים.",
      icon: "🌟"
    }
  ];

  return (
    <>
      <div className={styles.reveal + ' w-full space-y-4'}>
        <div className="text-center space-y-2">
          <Image src="/home-image.png" width={100} height={100} alt="" priority
            className={styles.illustration + ' mx-auto'} />
          <Typography variant="h1" className="font-savyon text-4xl text-primary-900">
            המתכונים שלנו
          </Typography>
          <Typography variant="body" className="text-secondary-700">
            המקום לשמור ולשתף את המתכונים המשפחתיים
          </Typography>
        </div>

        <Card className="rounded-3xl shadow-warm">
          <CardHeader className="space-y-2 pb-4">
            <Typography variant="h2" className="text-xl font-semibold text-center">
              ברוכים הבאים
            </Typography>
            <Typography variant="body" className="text-center text-secondary-700 text-sm">
              אפשר לעיין במתכונים כאורח. לעריכה נדרשת הרשאה בטלגרם.
            </Typography>
          </CardHeader>
          <CardContent className="space-y-3">
            <TelegramLoginWidget onLogin={login} disabled={!!pending} />
            <div aria-hidden="true" className="flex items-center text-sm text-secondary-700 gap-3">
              <span className="flex-1 border-t" />או<span className="flex-1 border-t" />
            </div>
            <GuestLogin onLogin={() => login()} pending={pending} />
            {pending === 'telegram' && <p role="status" className="text-center text-primary-900">מתחברים דרך טלגרם…</p>}
            {failure && <p role="alert" className="text-center text-rose-800">{failure}</p>}
          </CardContent>
        </Card>

        <p className="text-center text-secondary-700 text-sm">
          בכניסה לאתר אתם מסכימים{" "}
          <button onClick={() => setShowTerms(true)} className="text-primary-900 underline underline-offset-4 min-h-11">
            לתנאי השימוש
          </button>
        </p>
      </div>

      <Modal
        isOpen={showTerms}
        onClose={() => setShowTerms(false)}
        title="תנאי שימוש והנחיות לחיים טובים יותר"
        size="lg"
      >
        <div className="space-y-8 p-6">
          <Typography variant="body" className="text-center text-lg text-primary-900 font-medium mb-8">
            ברוכים הבאים למשפחת המתכונים שלנו
          </Typography>
          
          {termsContent.map((term, index) => (
            <div key={index} className="space-y-3 bg-secondary-50/50 p-4 rounded-lg">
              <div className="flex items-center gap-3">
                <span className="text-2xl">{term.icon}</span>
                <Typography variant="h3" className="text-lg font-medium text-primary-900">
                  {term.title}
                </Typography>
              </div>
              <Typography variant="body" className="text-secondary-700 leading-relaxed">
                {term.content}
              </Typography>
            </div>
          ))}

          <div className="mt-8 pt-6 border-t border-secondary-200">
            <Typography variant="body" className="text-center text-primary-900 font-medium">
              ״טעם טוב מתחיל באנשים טובים״
            </Typography>
            <Typography variant="h4" className="text-center block mt-2 text-secondary-700">
              צוות המתכונים שלנו
            </Typography>
          </div>
        </div>
      </Modal>
    </>
  );
};

export default Page;
