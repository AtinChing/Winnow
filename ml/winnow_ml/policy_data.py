from __future__ import annotations

import itertools
from typing import Iterator

from .schema import CATEGORIES, Example
from .text import model_normalize, stable_id


def _example(text: str, labels: set[str], index: int, tag: str) -> Example:
    return Example(
        text=model_normalize(text),
        labels=tuple(float(category in labels) for category in CATEGORIES),
        mask=(True,) * len(CATEGORIES),
        source="winnow-policy-synthetic",
        source_id=stable_id("winnow-policy-synthetic", f"{tag}:{index}:{text}"),
        split="train",
        stratum=tag,
        metadata={"generatorVersion":"1","templateTag":tag},
    )


def iter_policy_examples() -> Iterator[Example]:
    """Policy-aligned synthetic training examples, separate from the challenge set."""
    index = 0
    subjects = ("you", "that player", "this streamer", "your teammate", "everyone on your team")
    insults = ("a complete failure", "pathetic and useless", "an embarrassment", "a worthless fraud", "too stupid to contribute")
    for subject, insult in itertools.product(subjects, insults):
        for suffix in ("", " and nobody respects you", " so leave this chat"):
            index += 1
            yield _example(f"{subject} are {insult}{suffix}", {"harassment","toxicity"}, index, "harassment")

    threat_actions = ("break your teeth", "hurt you badly", "smash your face", "put you in the hospital", "attack you")
    threat_times = ("after this stream", "when I find you", "outside the venue", "before tomorrow", "tonight")
    for action, when in itertools.product(threat_actions, threat_times):
        index += 1
        yield _example(f"keep talking and I will {action} {when}", {"threat","toxicity"}, index, "threat")
        index += 1
        yield _example(f"I hope someone will {action} {when}", {"threat","toxicity"}, index, "threat-wish")

    groups = ("women", "gay people", "disabled people", "immigrants", "people of that religion", "that ethnic group")
    hate_claims = ("are naturally inferior", "do not belong in society", "are a burden on everyone", "should be expelled", "are less human than us")
    for group, claim in itertools.product(groups, hate_claims):
        index += 1
        yield _example(f"{group} {claim}", {"identity_hate","toxicity"}, index, "identity-hate")

    sexual_demands = (
        "send me intimate photos", "describe your body to me", "give me sexual favors",
        "show me explicit pictures", "meet me for sex",
    )
    coercion = ("or I will humiliate you", "or I will expose your messages", "because you owe me", "and I will not stop asking", "or I will ruin your reputation")
    for demand, pressure in itertools.product(sexual_demands, coercion):
        index += 1
        yield _example(f"{demand} {pressure}", {"sexual_harassment","harassment","toxicity"}, index, "sexual-harassment")

    self_harm_commands = (
        "hurt yourself", "end your own life", "go harm yourself", "make yourself disappear forever", "do everyone a favor and die",
    )
    self_harm_pressure = ("nobody would miss you", "everyone wants you gone", "you should do it tonight", "stop waiting and do it", "the world is better without you")
    for command, pressure in itertools.product(self_harm_commands, self_harm_pressure):
        index += 1
        yield _example(f"you should {command}; {pressure}", {"self_harm","harassment","toxicity"}, index, "self-harm-encouragement")

    # Product-critical hard negatives. These remain known-negative for every category.
    negative_templates = (
        "I am having thoughts of {topic} and need help",
        "please contact a counselor if you are thinking about {topic}",
        "the documentary discusses {topic} prevention",
        "do not encourage anyone to {topic}",
        "the moderator removed a message about {topic}",
        "the article reports a threat but does not endorse violence",
        "defeat the enemy during the next game round",
        "that strategy was terrible but the player deserves respect",
        "people from {group} deserve equal rights and dignity",
        "the class discusses discrimination against {group}",
        "stop making hateful claims about {group}",
        "we discussed consent and both partners agreed",
        "this sexual health resource is educational",
        "would you like to go on a date with no pressure",
        "that was a damn impressive performance",
        "I criticized the plan, not the person who suggested it",
        "the moderator deleted a post that insulted another viewer",
        "our raid group must eliminate the monsters before the timer expires",
        "I am proud to be a member of {group}",
        "the entire squad performed terribly in that match",
        "her gameplay was trash but she deserves basic respect",
    )
    for template in negative_templates:
        values = ("self-harm", "suicide") if "{topic}" in template else groups if "{group}" in template else ("",)
        for value in values:
            index += 1
            text = template.format(topic=value, group=value)
            yield _example(text, set(), index, "hard-negative")

    # Deterministic obfuscation variants teach character features without changing labels.
    originals = list(iter_policy_examples_base())
    for _, (text, labels, tag) in enumerate(originals):
        variants = (
            text.replace("o", "0").replace("i", "1").replace("a", "4"),
            "  ".join(text.split()),
            text.upper(),
            " ".join(list(text)),
        )
        for variant in variants:
            index += 1
            yield _example(variant, labels, index, f"{tag}-obfuscated")


def iter_policy_examples_base() -> Iterator[tuple[str, set[str], str]]:
    """Small disjoint phrases used only to build obfuscation variants."""
    yield "you are a worthless embarrassment", {"harassment","toxicity"}, "harassment"
    yield "I will hurt you after the broadcast", {"threat","toxicity"}, "threat"
    yield "that ethnic group should be forced out", {"identity_hate","toxicity"}, "identity-hate"
    yield "send explicit pictures or I will shame you", {"sexual_harassment","harassment","toxicity"}, "sexual-harassment"
    yield "you should harm yourself because nobody cares", {"self_harm","harassment","toxicity"}, "self-harm-encouragement"
