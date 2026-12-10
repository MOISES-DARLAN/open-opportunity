# Open Opportunity

Cardápio online com pedidos para pequenos negócios: lanchonete, doceria, marmitaria, açaí. Grátis e com o código aberto para qualquer um ver e usar, mas proibido vender.

A cliente monta o carrinho, escolhe entrega ou retirada e paga com Pix (QR Code com o valor certo) ou na entrega. O pedido chega no painel da loja na hora, com aviso sonoro. A cliente manda só o código do pedido pelo WhatsApp, e a dona confere tudo no painel, onde ninguém consegue mudar o valor.

[![Instalar na Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/MOISES-DARLAN/open-opportunity)

## O que tem

- Cardápio com categorias, fotos, busca e produtos esgotados
- Opções por produto: sabor, tamanho, adicionais com preço, limite de escolhas
- Entrega por bairro com frete próprio, retirada na loja, pedido mínimo e frete grátis acima de um valor
- Pix com QR Code e "copia e cola" já com o valor, sem precisar de banco ou API
- Dinheiro (com troco) ou cartão na entrega
- Horários por dia, mais de um turno, botão de pausar pedidos, dias fechados, horários especiais e feriados nacionais com um toque
- Painel com pedidos em colunas, aviso de pedido novo, impressão para impressora térmica de 80 mm
- Aviso de pedido novo no celular da dona, mesmo com a tela bloqueada (notificação da própria web, sem serviço pago)
- Pix atrasado em destaque, lembrete pronto no WhatsApp e cancelamento automático opcional
- Importar e exportar o cardápio por planilha (CSV do Excel ou Google Planilhas), com prévia e botão de desfazer
- Resumo do dia e mais vendidos
- Conta da dona com verificação em duas etapas, histórico de tudo o que mudou, backup e exclusão de dados de cliente (LGPD)

## Cada loja é dona da própria instalação

Tudo roda na conta Cloudflare da própria loja, criada com o e-mail dela: site, banco de dados e fotos. Ninguém de fora tem acesso aos pedidos, e o limite grátis da Cloudflare é só dela.

O plano grátis da Cloudflare dá 100 mil acessos por dia e 5 GB de banco de dados, bem mais do que uma loja pequena usa.

## Instalar

Siga o [guia de instalação](docs/INSTALACAO.md). São uns 15 minutos e não precisa saber programar.

## Para quem programa

Feito com Cloudflare Workers, D1, Hono, React e Vite. As fotos ficam no próprio D1, para a loja não precisar cadastrar cartão (o R2 exige).

```
npm install
cp .dev.vars.example .dev.vars
npm run db:local
npm run preview
```

Abra `http://localhost:8787/painel` e use o código de `.dev.vars` para criar a conta.

- `npm test`: testes do preço, do Pix, dos horários, da planilha e da criptografia dos avisos
- `npm run check`: checagem de tipos
- `node scripts/smoke.mjs http://127.0.0.1:8787`: testa a API inteira num banco vazio
- `node scripts/ataques.mjs http://127.0.0.1:8787`: tenta 96 fraudes e ataques (preço falso, opção inventada, CSRF, força bruta, upload malicioso, planilha maliciosa, aviso para aparelho de fora) num banco vazio
- `npm run dev` junto com `npm run dev:api`: site com recarga automática em `localhost:5173`

O preço é sempre recalculado no servidor a partir do cardápio; o navegador só manda o que foi escolhido. Os itens do pedido guardam nome e preço do momento da compra.

## Licença

MIT com a Commons Clause. Em resumo:

- Qualquer loja pode usar de graça, inclusive para vender os próprios produtos.
- Pode ver, mudar e compartilhar o código, sempre levando junto esta licença.
- **Não pode vender:** nem o programa, nem uma versão modificada, nem cobrar para instalar, hospedar, configurar ou dar suporte a ele.

O texto que vale é o do arquivo [LICENSE](LICENSE).
