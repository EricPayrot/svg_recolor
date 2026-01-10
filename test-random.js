// Quick test of random selection logic
function testRandomSelection() {
  const seed = 12345;
  const numShapes = 1000; // Test with more shapes

  [1, 5, 10, 25, 50, 75, 90].forEach(percent => {
    let selectedCount = 0;
    for (let i = 0; i < numShapes; i++) {
      const seededValue = (seed + i * 123456789) % 1000000;
      const randomValue = seededValue / 1000000;
      if (randomValue < (percent / 100)) {
        selectedCount++;
      }
    }
    console.log(`${percent}%: Selected ${selectedCount} out of ${numShapes} shapes (${(selectedCount/numShapes*100).toFixed(1)}%)`);
  });

  // Test with different seeds
  console.log('\nTesting different seeds with 50%:');
  [12345, 67890, 99999].forEach(testSeed => {
    let selectedCount = 0;
    for (let i = 0; i < numShapes; i++) {
      const seededValue = (testSeed + i * 123456789) % 1000000;
      const randomValue = seededValue / 1000000;
      if (randomValue < 0.5) { // 50%
        selectedCount++;
      }
    }
    console.log(`Seed ${testSeed}: ${selectedCount} shapes (${(selectedCount/numShapes*100).toFixed(1)}%)`);
  });
}

testRandomSelection();