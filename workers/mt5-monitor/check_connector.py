"""Installation import check: file-based to avoid Windows PowerShell -c quoting."""
import MetaTrader5
print("MT5 connector import succeeded; version", MetaTrader5.__version__)
