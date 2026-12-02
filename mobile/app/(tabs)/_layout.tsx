import React, { useState } from 'react';
import { Tabs, useRouter } from 'expo-router';

import { StudyDeck } from '@/api/client';
import { UploadSheet } from '@/components/library/UploadSheet';
import { LiquidGlassDock } from '@/components/navigation/LiquidGlassDock';

export default function TabsLayout() {
  const router = useRouter();
  const [uploadOpen, setUploadOpen] = useState(false);

  const handleUploaded = (deck: StudyDeck) => {
    setUploadOpen(false);
    router.push({ pathname: '/deck/[id]', params: { id: deck.deck_id } });
  };

  return (
    <>
      <Tabs
        screenOptions={{ headerShown: false }}
        tabBar={(props) => (
          <LiquidGlassDock {...props} onAddPress={() => setUploadOpen(true)} />
        )}
      >
        <Tabs.Screen name="index" options={{ title: 'Library' }} />
        <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
      </Tabs>

      <UploadSheet
        visible={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={handleUploaded}
      />
    </>
  );
}
