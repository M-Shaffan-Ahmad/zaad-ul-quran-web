const ARABIC_INDIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export function AyahRosette({ number }: { number: number }) {
  const arabicNumber = String(number).replace(/\d/g, (digit) => ARABIC_INDIC_DIGITS[Number(digit)]);

  return (
    <span className="ayah-rosette" role="img" aria-label={`Ayah ${number}`}>
      <svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">
        <path d="M24 3.5 29.2 10.2 38.1 9.9 37.8 18.8 44.5 24 37.8 29.2 38.1 38.1 29.2 37.8 24 44.5 18.8 37.8 9.9 38.1 10.2 29.2 3.5 24 10.2 18.8 9.9 9.9 18.8 10.2Z" />
        <circle cx="24" cy="24" r="15.5" />
      </svg>
      <span aria-hidden="true" className="font-surah">{arabicNumber}</span>
    </span>
  );
}
