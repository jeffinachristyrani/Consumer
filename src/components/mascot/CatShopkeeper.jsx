import { useState } from 'react';
import catMascotImg from '../../assets/mascot/cat-shopkeeper.png';

const SHOPKEEPER_TIPS = [
  'Meow! Tap any product on the shelf to inspect its unit price, MRP, and packed-on dates.',
  'Always compare price per 100 g, 100 ml, or piece — a big discount banner is not always the best deal!',
  'Inspect every "Packed On" and "Best Before" date carefully on food and perishable items.',
  'A slightly pricier pack with a real benefit can still be a smart choice — read the details carefully!',
  'Watch out for multi-buy offers: make sure you actually need 2 packs and check the total bill.',
  'Stick to your shopping list! Extra distractor shelves are here to test your focus.',
];

export function CatShopkeeper({ variant = 'banner', message, interactive = true }) {
  const [tipIndex, setTipIndex] = useState(0);
  const currentMessage = message || SHOPKEEPER_TIPS[tipIndex];

  const handleNextTip = () => {
    if (!interactive || message) return;
    setTipIndex((prev) => (prev + 1) % SHOPKEEPER_TIPS.length);
  };

  if (variant === 'hero') {
    return (
      <div className="mascot-hero">
        <div className="mascot-hero__blob" aria-hidden="true" />
        <img
          src={catMascotImg}
          alt="Milo the cat shopkeeper wearing a sage-green apron and holding a straw shopping basket"
          className="mascot-hero__img"
        />
        <div className="mascot-hero__tag">
          <span>Milo</span> • Storekeeper
        </div>
      </div>
    );
  }

  return (
    <div className="mascot-tip" role="status">
      <div className="mascot-tip__avatar">
        <img src={catMascotImg} alt="Milo the cat shopkeeper" />
      </div>
      <div className="mascot-tip__bubble">
        <div className="mascot-tip__name">Milo says</div>
        <p className="mascot-tip__text">{currentMessage}</p>
      </div>
      {interactive && !message && (
        <button
          type="button"
          className="sc-btn sc-btn--sm sc-btn--butter mascot-tip__btn"
          onClick={handleNextTip}
        >
          Next tip
        </button>
      )}
    </div>
  );
}
