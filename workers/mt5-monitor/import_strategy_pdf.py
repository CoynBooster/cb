"""Private local PDF text-index command. Does not train AI, approve rules or trade."""
import argparse
from strategy_registry import StrategyRegistry

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("pdf");p.add_argument("--database",required=True);p.add_argument("--owner",required=True)
    args=p.parse_args();registry=StrategyRegistry(args.database)
    try:
        identity=registry.add_pdf(args.owner,args.pdf)
        print("PDF text indexed privately. Document ID:",identity)
        print("Review extracted pages, create structured rule draft, approve exact version and evaluate. No model trained or order authorized.")
    finally:registry.close()

if __name__=="__main__":main()
