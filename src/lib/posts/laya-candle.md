---
title: 'laya-candle: watching a decision model think'
description: 'I ported Laya inference to Rust with Candle. Step through a real run, from tokens to answer.'
date: '2026-12-27'
author: 'Mann Lohchab'
published: true
---

Most models we talk about write text. [Laya](https://huggingface.co/convaiinnovations/laya) answers questions instead: you give it some text (the state), a question, and the allowed answers, and it returns a probability for each one. There is nothing to generate token by token. One forward pass gives the decision.

[laya-candle](https://github.com/mannlohchab/laya-candle) is my Rust port of the English model's inference, built on Hugging Face Candle.

## Three kinds of question

- **choice**: pick one of several named options, such as which department gets a ticket
- **score**: place it on an ordered scale, such as how urgent it is
- **noul**: a yes or no statement, such as whether the writer threatens to leave

## See it run

Pick a message and a question, then press play. The tokens, attention weights and scores were recorded from laya-candle running on a CPU. The page replays them; the model itself is not running in your browser.

<div data-demo="laya"></div>

## The whole model

All 28 encoder layers and the two decision layers, recorded from the same runs. Each plate holds the values of every token after that layer. Press play to watch a message move through, choose "Inside layer" to open one up into its attention matrix, its 16 heads and its feed-forward block, or open [the full explorer](/laya) for every number.

<div data-demo="laya-model"></div>

The answer probabilities for earlier layers are read by passing each layer through the model's own scorer. The scorer was only trained on the last layer, so those numbers jump around. It is still interesting to see where an answer settles.

## What happens inside

The question, the options and the message go into a single sequence:

```text
[CLS] <type> question: <instructions> [SEP]
[MASK] option … [MASK] option … [SEP]
state [SEP]
```

Each option gets its own `[MASK]` token in front of it. That position is where the model will later read the option's score.

A ModernBERT-large encoder reads the whole sequence. An embedding for the question type is added to every token, and two more transformer layers, the decision head, run on top. A small scorer then turns the vector at each `[MASK]` into one number.

Those numbers are divided by a temperature that depends on the question type and the number of options, and a softmax turns them into probabilities. The model also has a second small head that estimates whether to act on the answer or escalate it.

## Porting it to Candle

Candle already has ModernBERT, so the work was mostly in the parts around it:

- renaming the checkpoint's `encoder.` weights to the `model.` prefix Candle expects
- rewriting PyTorch's `TransformerEncoderLayer`, norm first, for the decision head
- porting how the sequence is built, including what gets truncated when it is too long
- porting the decoding: temperatures, softmax, and the three answer shapes

The heart of the scorer is short:

```rust
let logits = m
    .apply(&self.scorer_norm)?
    .apply(&self.scorer_fc1)?
    .gelu()?
    .apply(&self.scorer_fc2)?
    .squeeze(D::Minus1)?;
```

## Run it yourself

Clone the repository, download the English model into your Hugging Face cache, and run the demo:

```bash
git clone https://github.com/mannlohchab/laya-candle && cd laya-candle
hf download convaiinnovations/laya rl_agent_config.json model.safetensors \
  encoder/config.json tokenizer/tokenizer.json
cargo run --release -- --demo
```

## Reading the picture carefully

The bars at head layer 1 come from running the scorer early. It was trained to read the last layer, so treat them as a peek and not as the model's answer. The arcs are attention averaged over all heads: they show where a marker looked, which is not the same as why it decided.
