# Contributing to Smooth Orion

Smooth Orion's own code is under the Apache License, Version 2.0. See `LICENSE` and `NOTICE`.

## Contributions

Send changes as a pull request. Describe what changed and how you checked it.

A contribution is submitted under the Apache License 2.0. Do not add a separate contributor licence agreement. By submitting a contribution, you confirm that you have the right to submit it and that it does not include someone else's code, model, or asset under terms you cannot grant.

## Third-party material

Do not relicense a dependency or a model under Apache 2.0.

Keep existing copyright notices. If you add a dependency or a model, run `npm run licenses` and update `THIRD_PARTY_NOTICES.md` and `public/oss-inventory.json`. The licence audit reads the production lockfile, so the same notices are produced on every machine. A scanner identifier is not an approval. Unknown, custom, or restricted licences need a note in `license-review.json` and a decision from the project owner.

You may use Smooth Orion for free for non-commercial purposes. NLLB-200 may be downloaded for subtitle languages other than English or Original. CC-BY-NC-4.0 covers that free non-commercial use of the model. The project owner accepted it on that basis. Do not put the weights in the installer. Do not add any other model whose licence restricts commercial use unless that acceptance is written in the notices.

## Reviews

A review should check behaviour, and also check that new packages and models are named in the notices.
