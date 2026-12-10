import React from 'react';
import { Composition, type CalculateMetadataFunction } from 'remotion';
import defaults from '../public/brands/fitcoach/props.json';
import { Promo } from './Promo';
import type { PromoProps } from './types';

const FPS = 30;
const meta: CalculateMetadataFunction<PromoProps> = ({ props }) => ({
  durationInFrames: Math.ceil(props.timings.total * FPS),
});

export const Root: React.FC = () => (
  <>
    <Composition
      id="Promo"
      component={Promo}
      width={1920}
      height={1080}
      fps={FPS}
      durationInFrames={300}
      defaultProps={defaults as unknown as PromoProps}
      calculateMetadata={meta}
    />
    <Composition
      id="PromoSquare"
      component={Promo}
      width={1080}
      height={1080}
      fps={FPS}
      durationInFrames={300}
      defaultProps={defaults as unknown as PromoProps}
      calculateMetadata={meta}
    />
  </>
);
