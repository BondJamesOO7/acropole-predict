# Acropole Predict v2: plano do contrato

Estado: rascunho para sua aprovação. Nenhum código do v2 foi escrito.
Rede: Arc Testnet apenas. Token da aposta: USDC (0x3600000000000000000000000000000000000000, 6 casas).
Base: o contrato atual (v1), já revisado e testado. O v2 mantém tudo o que o v1 faz e muda só o que está abaixo.

## 1. Por que um contrato novo

O dono do v1 é a carteira de deploy compartilhada da plataforma (`0x5B12...Ef42`). Ninguém do projeto tem a chave dela, então o dono não pode ser trocado. Qualquer mudança de dono exige um contrato novo, em outro endereço. O v1 continua funcionando, e os 6 mercados antigos seguem lá.

## 2. O que muda (resumo)

| # | Mudança | Motivo |
|---|---|---|
| 1 | Dono = sua carteira 2 (`0x6400A530A213568D4227F7Dc000902d15FA4e19B`), com transferência em duas etapas | Você controla o contrato. A transferência exige que o novo dono aceite, para não perder o contrato por um endereço errado |
| 2 | Novo papel "resolvedor", trocável só pelo dono | Permite ligar um robô depois sem dar a ele o poder de dono |
| 3 | Horário do resultado (`resultTime`) gravado no contrato | Hoje a regra de 2 horas e o horário só existem no app. No v2 o contrato impõe |
| 4 | Janela de contestação antes de o resultado valer | Se o robô errar ou a chave dele vazar, o dono corrige antes de qualquer pagamento |
| 5 | Prazo de reembolso conta a partir do horário do resultado, não do fechamento | Remove o limite atual de 48 horas entre fechamento e resultado, então vale para mercados longos |

## 3. Regras do v2

**Criar mercado:** `createMarket(question, closeTime, resultTime)`.
- `closeTime` precisa estar no futuro.
- `resultTime >= closeTime + 2 horas`. O contrato recusa menos que isso, então ninguém aposta sabendo o resultado.
- `resultTime` no máximo 365 dias à frente.

**Apostar:** igual ao v1, só antes de `closeTime`. Sem taxa.

**Definir o resultado:** `resolve(marketId, yesWins)`.
- Quem pode: o criador do mercado, o resolvedor ou o dono.
- Só depois de `resultTime` e antes de `resultTime + 3 dias`.
- Uma vez só, com uma exceção: durante a janela de contestação o dono pode substituir o resultado (item 4).
- O resultado fica **proposto**. Ele só vale depois da janela.

**Janela de contestação:** `disputeWindow`, definida na criação do contrato e imutável. Padrão sugerido: **2 horas**. Durante a janela, o dono pode corrigir o resultado com `overrideResult`. Passada a janela, ninguém muda mais. Se `disputeWindow` for 0, o resultado vale na hora (como no v1).

**Resgatar:** igual ao v1, mas só depois de o resultado valer. Se o lado vencedor não tem apostas, ou se ninguém definiu o resultado até `resultTime + 3 dias`, todos recebem a aposta de volta.

**Papéis**
| Quem | Pode | Não pode |
|---|---|---|
| Dono (carteira 2) | resolver qualquer mercado, corrigir resultado na janela, trocar o resolvedor, transferir a posse | mexer no dinheiro dos usuários, pausar, mudar regras, cobrar taxa |
| Resolvedor (começa igual ao dono; depois pode ser o robô) | resolver qualquer mercado | corrigir resultado depois de proposto, trocar papéis |
| Criador do mercado | resolver o próprio mercado | resolver mercados dos outros |
| Qualquer pessoa | criar mercados, apostar, resgatar, pedir reembolso | resolver |

## 4. O que NÃO muda
Sem taxa, sem pausa, sem upgrade, sem saque do dinheiro dos usuários pelo dono. O dinheiro nunca fica preso: se ninguém definir o resultado, todos recebem de volta.

## 5. Riscos e como o v2 reduz cada um

| Risco | Efeito | Mitigação |
|---|---|---|
| Chave do dono (carteira 2) vazar | Atacante resolve mercados e troca o resolvedor | Usar carteira própria só para isso, com proteção forte. O dono não tem acesso ao dinheiro, só aos resultados |
| Chave do robô (resolvedor) vazar | Resultados errados propostos | O dono troca o resolvedor e corrige as propostas na janela de 2 horas |
| Robô lê fonte errada (CoinGecko fora do ar) | Resultado errado | O robô não propõe se a fonte falhar (fica sem resultado, e vale o reembolso). Janela de contestação como segunda proteção |
| Dono some | Mercados sem correção | Criadores continuam resolvendo os seus. Sem resultado em 3 dias após o horário, reembolso automático |
| Resolver antes da hora | Resultado antes do evento | O contrato recusa antes de `resultTime` |
| Aposta com o resultado já conhecido | Ganho injusto | O contrato impõe fechamento 2 horas antes do resultado |

## 6. Mudanças no app

- O app lê dois contratos: **v1 (antigo)** só para ver, resolver e resgatar os 6 mercados antigos, e **v2** para tudo o que for novo.
- Cada mercado e cada ação (apostar, resolver, resgatar) usa o endereço do contrato de origem. Os mercados antigos mostram o selo "v1".
- Feed de atividade e ranking de apostadores somam os dois contratos.
- O formulário de criar mercado passa a enviar também o horário do resultado ao contrato.
- Botão de resolver mostra o estado "proposto, contestação aberta até X" durante a janela.
- O painel do dono mostra uma ação "Corrigir resultado" nos mercados em janela de contestação.

## 7. Resolução automática (fase seguinte, fora deste contrato)

O robô é um programa externo: a cada poucos minutos procura mercados com `resultTime` vencido, lê a fonte (CoinGecko, com a CoinMarketCap de reserva, ou a DefiLlama) e propõe o resultado com a carteira do resolvedor. Precisa de uma hospedagem que rode tarefas agendadas e de uma chave guardada como segredo. O contrato v2 só prepara o papel. O robô será outro passo.

## 8. Testes e entrega
- Testes do v1 reaproveitados e ampliados: horário do resultado, regra de 2 horas, janela de contestação (corrigir dentro, recusar fora), papéis, troca de resolvedor, transferência de dono em duas etapas, reembolso por prazo, invariantes de saldo.
- Revisão de segurança e análise estática antes do deploy.
- Deploy só na Arc Testnet, com o dono = carteira 2.

## 9. Decisões que preciso de você
1. **Janela de contestação:** 2 horas (sugerido), outro valor, ou 0 (sem janela)?
2. **Resolvedor inicial:** igual ao dono (sugerido, até o robô existir) ou outro endereço?
3. **Dono:** confirmar `0x6400A530A213568D4227F7Dc000902d15FA4e19B`.
