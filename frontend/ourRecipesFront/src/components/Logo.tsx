import Image from "next/image";
import styles from './discovery.module.css';

const Logo = () => {
  return (
    <div className={styles.brand + ' flex items-center gap-2 text-[1.35rem] sm:text-2xl font-normal'}>
      <span>
        המתכונים שלנו
      </span>
      {/* The hand-drawn heart lifted from the app logo, instead of a generic emoji */}
      <Image
        src="/logo-heart.png"
        alt=""
        width={122}
        height={109}
        priority
        className="h-6 w-auto"
      />
    </div>
  );
};

export default Logo;
