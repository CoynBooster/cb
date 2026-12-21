"""Explicit development/validation/final split and once-only local final ledger.

Ledger is an accidental-retest guard, NOT a tamper-proof research authority.
"""
from dataclasses import asdict, replace
import json
from pathlib import Path
import re
from .data import audit, dataset_ticks, load_dataset, utc_ms
from .engine import simulate

SPLITS = {
    'development': ('2015-01-01T00:00:00Z', '2022-01-01T00:00:00Z'),
    'validation': ('2022-01-01T00:00:00Z', '2024-01-01T00:00:00Z'),
    'final': ('2024-01-01T00:00:00Z', '2027-01-01T00:00:00Z'),
}


def thresholds(base, stressed):
    m=base['metrics']; s=stressed['metrics']
    return dict(profit_factor_at_least_1_2=m['profit_factor'] is not None and m['profit_factor']>=1.2,
                drawdown_under_15_percent=m['max_drawdown_percent']<15,
                at_least_300_trades=m['trades']>=300,
                positive_profit_after_costs=m['net_profit']>0,
                profitable_at_double_slippage=s['net_profit']>0)


def run_study(manifest_path, strategy_factory, contract, policy, swaps, *, split,
              study_id, strategy_code_sha256, ledger_dir, allow_final=False):
    """Fresh identical strategy instances for baseline/double-slippage. No AI.

    This is a library interface for Stage 2 reviewed deterministic strategies;
    Stage 1 intentionally contains no market entry strategy or parameter search.
    """
    if split not in SPLITS or not re.fullmatch(r'[A-Za-z0-9_-]{1,80}',study_id): raise ValueError('Invalid split/study id')
    if not re.fullmatch(r'[a-f0-9]{64}',strategy_code_sha256): raise ValueError('Strategy code hash required')
    contract.validate(); policy.validate()
    manifest,paths,fingerprint=load_dataset(manifest_path)
    if contract.symbol!=manifest['symbol']: raise ValueError('Contract/dataset symbol mismatch')
    if split=='final' and not allow_final: raise ValueError('Final test locked until explicit approval')
    start,end=(utc_ms(x) for x in SPLITS[split])
    if split=='development' and contract.symbol=='BTCUSD': start=utc_ms('2017-01-01T00:00:00Z')
    report_audit=audit(paths,start_ms=start,end_ms=end)
    reservation=None
    frozen=dict(study_id=study_id,dataset_sha256=fingerprint,strategy_sha256=strategy_code_sha256,
                contract=asdict(contract),policy=asdict(policy),swap_schedule=swaps,split=split)
    if split=='final':
        directory=Path(ledger_dir);directory.mkdir(parents=True,exist_ok=True)
        # One reservation per study and symbol, not per parameter set. Failed or
        # interrupted runs remain reserved, preventing silent optimization.
        reservation=directory/f'final-{study_id}-{contract.symbol}.json'
        with reservation.open('x',encoding='utf-8') as f: json.dump(dict(status='reserved',frozen=frozen),f,allow_nan=False)
    def fresh():
        # Don't expose future data during warmup or across split boundaries.
        return dataset_ticks(paths)
    results={}
    for label,multiplier in (('baseline',1),('double_slippage',2)):
        results[label]=simulate(fresh(),strategy_factory(),contract,replace(policy,slippage=policy.slippage*multiplier),
                                swaps,start_ms=start,end_ms=end)
    gates=thresholds(results['baseline'],results['double_slippage'])
    try:
        reviewed_from=utc_ms(manifest['reviewed_from_utc'])
        reviewed_until=utc_ms(manifest['reviewed_until_utc'])
        # Session closures rarely have a quote at precisely midnight. Do not
        # equate min/max tick timestamps with reviewed calendar completeness.
        full_span=reviewed_from<=start and reviewed_until>=end and utc_ms(manifest['retrieved_at'])>=end
    except (KeyError,TypeError,ValueError): full_span=False
    # A span check is never proof of quality/completeness. Explicit human review
    # required after closures/gaps, contracts, rights and execution assumptions.
    approved=manifest.get('coverage_reviewed') is True
    eligible=split=='final' and not manifest['synthetic'] and full_span and approved
    report=dict(**frozen,audit=report_audit,synthetic=manifest['synthetic'],requested_span_complete=full_span,
                coverage_reviewed=approved,results=results,thresholds=gates,
                verdict=('MEETS_NUMERICAL_THRESHOLDS_ONLY' if all(gates.values()) else 'FAIL_THRESHOLDS') if eligible else 'INCOMPLETE_NOT_QUALIFIED',
                warning='Scenario backtest, not proof of profit, HFT speed, independent strategy causality or broker fills. No real orders.')
    if reservation:
        # Never unlink reservation if serialization/process fails.
        with reservation.open('w',encoding='utf-8') as f: json.dump(dict(status='completed',report=report),f,allow_nan=False,indent=2)
    return report
