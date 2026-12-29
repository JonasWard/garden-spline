import type { Metadata } from 'next';

import { Breeder } from '@/components/breed/Breeder';
import { SceneBoundary } from '@/components/SceneBoundary';

export const metadata: Metadata = {
  title: 'Breed a timber shell',
  description: 'Pick a shell of bent laths, get eight relatives, and keep going.'
};

export default function BreedPage() {
  return (
    <SceneBoundary>
      <Breeder />
    </SceneBoundary>
  );
}
