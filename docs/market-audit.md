# Auditoria dos mercados (3 de dezembro de 2026)

Todos os mercados dos dois contratos foram lidos direto da Arc Testnet e comparados com o preço da CoinGecko às 00:00 UTC do dia citado em cada pergunta. Para refazer a qualquer momento: `bun run scripts/audit-markets.ts` (só lê, não envia nada).

Contratos: v2 `0x3c95f618a925450a9fbe9f40e1be0c3a818a2ac0`, v1 `0x39957a46115c33ebd09dd7d958c6912dec00884b`.

## Resumo

| Situação | Quantidade |
|---|---|
| Resultado confere com a fonte | 7 |
| Resultado diverge da pergunta ou da fonte | 2 |
| Venceu o prazo sem resultado (virou reembolso) | 4 |
| Ainda abertos (resultado em 4/12 e 1/1/2027) | 6 |

## Contrato v2

| # | Pergunta | Onchain | Fonte (CoinGecko) | Situação |
|---|---|---|---|---|
| 1 | BTC acima de $60.500 em 2/12 | proposto YES, na janela de contestação até 19:51 UTC | BTC $59.632,82 (abaixo), logo NO | **Diverge** (ver nota 1) |
| 2 | ETH acima de $1.700 em 2/12 | final NO | ETH $1.661,87 | Confere |
| 3 | SOL acima de $75 em 2/12 | proposto NO, final às 19:54 UTC | SOL $72,41 | Confere |
| 4 | HYPE acima de $69 em 2/12 | final NO | HYPE $67,72 | Confere |
| 5 a 9 | BTC, ETH, HYPE, ETH/BTC e SOL "maior que" 3/12 | abertos | resultado em 4/12 00:00 UTC | Em andamento |

## Contrato v1

| # | Pergunta | Onchain | Fonte (CoinGecko) | Situação |
|---|---|---|---|---|
| 1 | BTC acima de 100k "hoje" (17/11) | final NO | BTC $64.840,87 | Confere |
| 2 | BTC 28/11 maior que 27/11 | final NO | $59.871,67 contra $60.510,40 | Confere |
| 3 | ETH 28/11 maior que 27/11 | final NO | $1.661,11 contra $1.687,92 | Confere |
| 4 | SOL 28/11 maior que 27/11 | reembolso (sem resultado) | $71,59 contra $70,97 (YES) | Venceu sem resultado |
| 5 | HYPE 28/11 maior que 27/11 | final NO | $63,51 contra $62,23 (YES) | **Diverge** (ver nota 2) |
| 6 | Arc com mais de 850 milhões de transações até 1/1/2027 | aberto | resultado em 1/1/2027 | Em andamento |
| 7 | BTC acima de $60.000 em 29/11 | reembolso (sem resultado) | BTC $59.331,45 (NO) | Venceu sem resultado |
| 8 | ETH 29/11 maior que 28/11 | final NO | $1.646,13 contra $1.661,11 | Confere |
| 9 | SOL 29/11 maior que 28/11 | reembolso (sem resultado) | $70,46 contra $71,59 (NO) | Venceu sem resultado |
| 10 | HYPE acima de $65 em 29/11 | reembolso (sem resultado) | HYPE $62,73 (NO) | Venceu sem resultado |

## Notas

1. **v2 #1:** o título diz "acima de $60.500", mas a regra escrita na descrição compara com o dia anterior. A leitura pelo título dá NO. A leitura pela regra dá YES, e foi o que foi proposto. Como ninguém apostou em YES, o mercado vira reembolso de qualquer forma e ninguém perde nem ganha. Enquanto a janela de contestação estiver aberta, o dono (carteira 2) pode corrigir para NO e deixar o resultado igual ao título.
2. **v1 #5:** o resultado gravado é NO, mas a fonte indica YES. O contrato v1 não tem janela de contestação, então o resultado não pode ser alterado. Só havia 1 USDC em NO, que voltou para quem apostou, então não houve perda de dinheiro. O v2 foi criado, entre outras razões, para evitar isso.
3. **Reembolsos (v1 #4, #7, #9, #10):** o prazo para definir o resultado passou e os mercados foram reembolsados pelo contrato, como previsto. Quem apostou precisa clicar em "Take refund" para receber de volta (1, 2, 2 e 5 USDC).

## Para os próximos mercados

- Título e regra precisam dizer a mesma coisa. Os modelos do app geram os dois juntos.
- Defina o resultado antes do prazo de reembolso (3 dias depois do fechamento das apostas no v1; 3 dias depois do horário do resultado no v2).
- Guarde um print do preço da CoinGecko com a data, no momento de definir o resultado.
