// Test that different seeds produce different distributions
function testSeedDistribution() {
  const numShapes = 20; // Test with more shapes
  const percent = 50;

  console.log('Testing different seeds with 50% selection:');

  [123, 456, 789].forEach(seed => {
    let selectedCount = 0;

    for (let i = 0; i < numShapes; i++) {
      // Use Math.sin with combination of seed and index (same as in selection.ts)
      const combined = seed * 1000 + i;
      const randomValue = (Math.sin(combined) + 1) / 2; // Normalize sin(-1..1) to (0..1)
      if (randomValue < (percent / 100)) {
        selectedCount++;
      }
    }

    console.log(`Seed ${seed}: ${selectedCount}/${numShapes} shapes selected (${(selectedCount/numShapes*100).toFixed(1)}%)`);
  });
}

testSeedDistribution();