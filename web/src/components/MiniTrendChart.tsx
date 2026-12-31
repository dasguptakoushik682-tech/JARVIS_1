import React from 'react';

interface Props {
  changePercent: number | null;
  positiveColor: string;
  negativeColor: string;
  mutedColor: string;
}

export const MiniTrendChart: React.FC<Props> = ({
  changePercent,
  positiveColor,
  negativeColor,
  mutedColor,
}) => {
  if (changePercent == null) {
    return (
      <svg viewBox="0 0 80 22" width="70" height="20" aria-hidden="true">
        <line x1="2" y1="11" x2="78" y2="11" stroke={mutedColor} strokeWidth="1.5" strokeDasharray="3 3" opacity="0.5" />
      </svg>
    );
  }
  const up = changePercent >= 0;
  const stroke = up ? positiveColor : negativeColor;
  const points = up
    ? '2,18 16,15 30,16 44,10 58,12 78,4'
    : '2,5 16,8 30,7 44,13 58,12 78,19';

  return (
    <svg viewBox="0 0 80 22" width="70" height="20" aria-hidden="true">
      <polyline fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" points={points} />
    </svg>
  );
};
