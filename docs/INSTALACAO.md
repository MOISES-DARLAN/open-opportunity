# Como instalar o Open Opportunity

Leva uns 15 minutos. Você vai precisar de:

- um e-mail da loja (de preferência um só para isso)
- um computador (depois dá para cuidar de tudo pelo celular)
- uma conta no GitHub (grátis), que a Cloudflare usa para guardar a sua cópia

## 1. Criar a conta na Cloudflare

1. Entre em [dash.cloudflare.com/sign-up](https://dash.cloudflare.com/sign-up) e crie a conta com o e-mail da loja.
2. Confirme o e-mail.
3. Não precisa cadastrar cartão. O plano grátis é suficiente.

## 2. Instalar

1. Abra [github.com/MOISES-DARLAN/open-opportunity](https://github.com/MOISES-DARLAN/open-opportunity) e clique no botão **Instalar na Cloudflare**.
2. Entre com a conta da Cloudflare e com a do GitHub quando pedir.
3. A Cloudflare vai mostrar o que será criado: o site e o banco de dados (as fotos ficam guardadas nele). Pode deixar os nomes como estão.
4. No campo **SETUP_CODE**, invente um código secreto (por exemplo, `bolo-de-pote-2026-azul`). Anote. Ele serve só para criar a sua conta no painel.
5. Clique em **Criar e implantar**. Espere uns 2 minutos.

No fim aparece o endereço do seu site, algo como `open-opportunity.sua-loja.workers.dev`.

## 3. Configurar a loja

1. Abra o endereço do site com `/painel` no fim. Exemplo: `open-opportunity.sua-loja.workers.dev/painel`.
2. Digite o código secreto que você inventou.
3. Crie o seu acesso com e-mail e uma senha de pelo menos 10 caracteres.
4. O assistente pergunta o resto: nome, logo, cor, WhatsApp, chave Pix, bairros e horários.
5. Por último, cadastre as categorias e os produtos em **Cardápio**.

Pronto. Mande o endereço do site para as clientes e coloque na bio do Instagram e no WhatsApp Business.

## 4. Deixar mais seguro (recomendado)

Em **Conta e segurança**, ligue a **verificação em duas etapas**. Aí, além da senha, o painel pede um código do aplicativo autenticador do seu celular.

Baixe um **backup** de vez em quando e guarde num lugar seguro.

## Usar um endereço próprio (opcional)

Se você tiver um domínio (como `docequintal.com.br`), dá para usar ele no lugar do `workers.dev`:

1. Na Cloudflare, adicione o domínio em **Adicionar um site** e siga as instruções para trocar os servidores DNS onde você comprou o domínio.
2. Depois vá em **Workers e Pages**, abra `open-opportunity`, **Configurações** e **Domínios e rotas**, e adicione o domínio.

O domínio é a única parte que custa dinheiro (um `.com.br` sai por volta de R$ 40 por ano).

## Esqueci a senha

Não tem "esqueci a senha" por e-mail, para ninguém conseguir entrar só tendo acesso ao seu e-mail. Para criar uma senha nova:

1. Entre na Cloudflare, vá em **Armazenamento e bancos de dados**, **D1** e abra o banco `open-opportunity`.
2. Abra o **Console** e rode:

   ```
   DELETE FROM sessions; DELETE FROM users;
   ```

3. Abra `/painel` de novo. Ele vai pedir o código secreto (o SETUP_CODE) e deixar você criar o acesso outra vez. O cardápio, os pedidos e as configurações continuam lá.

Esqueceu também o código secreto? Em **Workers e Pages**, `open-opportunity`, **Configurações**, **Variáveis e segredos**, troque o valor de `SETUP_CODE`.

## Sobre o Pix

O QR Code é gerado no próprio site com a sua chave, no padrão do Banco Central, já com o valor e o código do pedido. O dinheiro cai direto na sua conta; o site não toca nele.

O site não sabe sozinho que o Pix caiu. Confira no app do banco e toque em **Marcar como pago** no painel.

Antes de divulgar, faça um pedido de teste e pague com o seu próprio celular para conferir se o nome e a cidade estão certos.

## Sobre as fotos

As fotos são diminuídas no seu navegador antes de subir (até 1200 px, formato WebP), e o site confere se o arquivo é mesmo uma imagem. Cada foto fica com no máximo uns 200 KB, então o espaço grátis dá para milhares delas.

## Atualizar para uma versão nova

O botão de instalar criou uma cópia do projeto no seu GitHub, ligada à Cloudflare. Toda vez que essa cópia muda, a Cloudflare publica a versão nova sozinha em alguns minutos. Para trazer as novidades do projeto original, peça ajuda a alguém que use GitHub ou abra uma conversa na página do projeto.
