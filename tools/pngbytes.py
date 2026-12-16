import os
import numpy as np
from PIL import Image

def png_bytes(path, b):
    """Store raw bytes losslessly as a 4096-wide 8-bit grayscale PNG."""
    W = 4096
    b = np.frombuffer(b, dtype=np.uint8) if not isinstance(b, np.ndarray) else b.ravel().view(np.uint8)
    H = -(-b.size // W)
    buf = np.zeros(W * H, np.uint8)
    buf[:b.size] = b
    Image.fromarray(buf.reshape(H, W), 'L').save(path, optimize=True, compress_level=9)
    return os.path.getsize(path)
