"""Independent arithmetic checks for the E2 dynamics contract (stdlib only)."""
from fractions import Fraction as F
import unittest

def conditional(mass, class_count, count):
    if class_count == 0:
        return None
    return F(mass) * count / class_count

def interval_average(a, ra, b, rb):
    if b <= a:
        raise ValueError("nonincreasing grid")
    return (b * F(rb) - a * F(ra)) / (b - a)

class DynamicsReference(unittest.TestCase):
    def test_denominators(self):
        self.assertEqual(conditional(F(1, 5), 4, 10), F(1, 2))
        self.assertEqual(conditional(F(1, 10), 6, 10), F(1, 6))
        self.assertIsNone(conditional(0, 0, 10))
    def test_telescoping(self):
        block = interval_average(4, 2, 10, 3)
        self.assertEqual(block, F(11, 3))
        self.assertEqual(4 * 2 + 6 * block, 30)
    def test_pairing(self):
        self.assertEqual(sum(a-b for a,b in [(F(2),F(1)),(F(4),F(5))])/2, 0)

if __name__ == "__main__":
    unittest.main()
