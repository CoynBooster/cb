"""Original Pulse source-sequence validator, NOT an indicator detector/order sender.

Source: owner PDF p19-20 plus archive Full Ruleset. Exact missing numerical
features/targets remain outside this module and require reviewed definitions.
It validates supplied evidence, never manufactures push/zone/swing/votes.
No I/O, network, AI, broker imports, secret/password input or trading authority.
"""
from dataclasses import dataclass


@dataclass(frozen=True)
class PulseEvidence:
    event_id: str
    kind: str  # ZONE, PUSH, RETURN, CONFIRM
    owner: str
    symbol: str
    timeframe: str
    zone_id: str
    direction: str  # BUY or SELL, never a presumed side from document title
    observed_ms: int
    source: str
    evidence: str  # feature/provenance reference, never passwords/account tokens
    # upstream closed-candle, causal features only; not inferred from current bid line
    closed: bool
    zone_relation: str  # DEFINE, AWAY, INSIDE, INSIDE from reviewed feature detector


@dataclass(frozen=True)
class Alignment:
    source_id: str
    family: str
    owner: str
    symbol: str
    direction: str
    observed_ms: int
    provenance: str
    approved: bool
    independent: bool


def validate_pulse(events, alignments, *, owner, symbol, now_ms, max_age_ms, rules_reviewed):
    """Return explanation/evidence, NEVER an execution authorization.

    max_age_ms is explicitly provided experiment policy, NO invented default.
    Independent families are supplied by reviewed feature mapping, NOT labels
    that prove statistical independence. Observations/Pulse cannot support self.
    Does not decide SL/TP, market geometry, final score, size or profitability.
    Multiple zones must be selected upstream under reviewed admin priority rules.
    All examples/tests are synthetic; not compiled strategy-library integration.
    """
    def wait(reason): return {"action": "WAIT", "reason": reason, "orderAuthorized": False}
    if not isinstance(owner,str) or not owner or not isinstance(symbol,str) or not symbol:
        return wait("ACCOUNT_CONTEXT_REQUIRED")
    if type(now_ms) is not int or now_ms<0 or type(max_age_ms) is not int or max_age_ms<=0:
        return wait("EXPLICIT_VALID_CLOCK_AND_EXPIRY_REQUIRED")
    if rules_reviewed is not True:return wait("UNRESOLVED_RULE_DEFINITIONS")
    if not isinstance(events,(list,tuple)) or len(events)>4 or not events:
        return wait("ONE_ZONE_SEQUENCE_REQUIRED")
    if not isinstance(alignments,(list,tuple)) or len(alignments)>200:return wait("INVALID_ALIGNMENT_INPUT")
    stages=("ZONE","PUSH","RETURN","CONFIRM")
    seen=set();zone=None;direction=None;last=-1
    for i,event in enumerate(events):
        if not isinstance(event,PulseEvidence):return wait("INVALID_EVIDENCE")
        if not all(isinstance(v,str) and 0<len(v)<=500 for v in (event.event_id,event.zone_id,event.source,event.evidence)):
            return wait("SOURCE_EVIDENCE_REQUIRED")
        if event.source.lower() in {"bid","ask","bid_line","ask_line","quote_line","mt5_bid_ask"}:
            return wait("QUOTE_LINE_IS_NOT_ADMIN_ZONE")
        if event.zone_relation!=("DEFINE","AWAY","INSIDE","INSIDE")[i]:
            return wait("REQUIRED_ZONE_RELATION_MISSING")
        if event.kind!=stages[i] or event.event_id in seen:return wait("ORDERED_UNIQUE_SEQUENCE_REQUIRED")
        if event.owner!=owner or event.symbol!=symbol:return wait("CROSSED_ACCOUNT_OR_SYMBOL")
        if event.closed is not True or event.timeframe not in {"M1","M5","M15","M30","H1","H4","D1","W1","MN1"}:
            return wait("CAUSAL_CLOSED_FEATURES_REQUIRED")
        if type(event.observed_ms) is not int or not last<event.observed_ms<=now_ms or now_ms-event.observed_ms>max_age_ms:
            return wait("EXPIRED_FUTURE_OR_REORDERED_EVIDENCE")
        if event.direction not in {"BUY","SELL"}:return wait("DIRECTION_REQUIRED")
        if zone is None:zone=event.zone_id;direction=event.direction
        if event.zone_id!=zone or event.direction!=direction:return wait("SAME_ZONE_AND_DIRECTION_REQUIRED")
        seen.add(event.event_id);last=event.observed_ms
    if len(events)<2:return wait("WAIT_FOR_PUSH")
    if len(events)<3:return wait("PUSH_WITHOUT_RETURN_NO_ENTRY")
    if len(events)<4:return wait("WAIT_FOR_IN_ZONE_CONFIRMATION")
    families=set();sources=set()
    for alignment in alignments:
        if not isinstance(alignment,Alignment):return wait("INVALID_ALIGNMENT")
        if alignment.owner!=owner or alignment.symbol!=symbol:return wait("CROSSED_ACCOUNT_OR_SYMBOL")
        if type(alignment.observed_ms) is not int or not 0<=now_ms-alignment.observed_ms<=max_age_ms:
            return wait("STALE_OR_FUTURE_ALIGNMENT")
        if alignment.direction not in {"BUY","SELL","WAIT"}:return wait("INVALID_ALIGNMENT_DIRECTION")
        if alignment.approved is not True:return wait("UNREVIEWED_SUPPORT_RULE")
        if alignment.direction=="WAIT":continue
        if alignment.direction!=direction:return wait("CONFLICTING_STRATEGY_EVIDENCE")
        if not all(isinstance(v,str) and 0<len(v)<=500 for v in (alignment.source_id,alignment.family,alignment.provenance)):
            return wait("SOURCE_EVIDENCE_REQUIRED")
        if alignment.family.lower() in {"pulse","pulse_sequence","observation","context_only"} or not alignment.independent:
            continue
        # Copies of same source OR family cannot inflate supporting vote count.
        if alignment.source_id in sources:continue
        sources.add(alignment.source_id);families.add(alignment.family)
    if not families:return wait("PULSE_NEVER_STANDS_ALONE")
    return {"action":direction,"reason":"PULSE_SEQUENCE_AND_OTHER_EVIDENCE_MATCH",
            "zoneId":zone,"eventIds":[e.event_id for e in events],
            "supportingGroups":sorted(families),"supportingGroupCount":len(families),
            "orderAuthorized":False,"riskValidated":False,
            "notice":"Evidence validation only: reviewed geometry, final confluence policy, broker SL/TP, size/cost and risk checks remain mandatory."}
