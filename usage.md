# Manual de Uso do Sistema 📖

Bem-vindo ao manual de uso do **Gerenciador de Finanças**. Aqui está como usar cada parte do aplicativo.

---

# 1. Instalação e atualizações

1. Baixe o instalador `Gerenciador-de-Financas-Setup-<versão>.exe` e abra-o.
2. O Windows pode mostrar o aviso azul do **SmartScreen** ("O Windows protegeu o computador"). Isso é normal para programas novos, ainda sem assinatura digital. Clique em **Mais informações** e depois em **Executar assim mesmo**.
3. Escolha a pasta de instalação (ou deixe a sugerida) e conclua. O atalho aparece na área de trabalho e no menu Iniciar.

**Atualizações:** quando há uma versão nova, o aplicativo a baixa sozinho e pergunta se você quer reiniciar agora. Se escolher **Depois**, ela é instalada quando você fechar o aplicativo. Seus dados não são afetados.

**Desinstalar** o aplicativo não apaga os seus dados.

**Outros aparelhos:**
- **No navegador**, sem instalar nada: **https://teogenes18.github.io/Sistema_gerencia_financas/app/** (seção 13).
- **No celular Android:** instale o arquivo `.apk` do app. O Android avisa que é um app de fora da Play Store: permita **instalar apps desconhecidos** para o app que abriu o arquivo (Arquivos, Chrome, Drive...) e toque em **Instalar**. Para atualizar, instale o APK novo por cima: os dados continuam.

---

# 2. Cadastro e login

- **Boas-vindas:** ao abrir o app, a logo aparece no centro, a moeda dá um giro e surge a tela de boas-vindas, com **Criar conta grátis** e **Já tenho conta**. A animação dura menos de 2 segundos, e um toque ou clique a pula. Se o sistema estiver com **reduzir movimento** (acessibilidade), a tela já abre pronta. No computador com contas já criadas, **Já tenho conta** vem primeiro. Quem está conectado (**Continuar conectado**, no navegador e no Android) vai direto para a tela inicial.
- No primeiro acesso, toque em **Criar conta grátis** (ou em **Cadastre-se**, na tela de entrar), informe nome, e-mail e senha e clique em **Cadastrar**. O app já entra na sua conta.
- Nas próximas vezes, informe o e-mail e a senha e clique em **Entrar** (ou tecle Enter).
- **Mostrar senha:** o botão de **olho** dentro do campo de senha mostra o que você digitou, para conferir se está certo. Clique de novo para esconder. Ele existe também no cadastro e nas senhas da sincronização.
- Várias pessoas podem usar o aplicativo no mesmo computador, cada uma com a própria conta: ninguém vê os dados de outra pessoa.
- Para sair, clique em **Sair**, no canto superior direito.

---

# 3. Tela inicial

- **Barra superior**, em todas as telas: o menu (**Início**, **Bancos**, **Categorias** e **Gráficos**), **Sincronização**, **Backup**, o botão do **modo escuro** (lua/sol) e **Sair**. Em janelas menores, Sincronização e Backup aparecem só como ícones: passe o mouse para ver o nome.
- **Resumo**, na faixa colorida:
  - o **Saldo Total**, que soma o saldo inicial dos bancos ativos e as transações **efetuadas** (as pendentes não entram);
  - as **receitas**, as **despesas** e o **resultado do mês** atual, também só com as efetuadas.
- **Esconder valores:** o botão de **olho**, ao lado de "Saldo Total", troca todos os valores por **R$ •••••** (na tela inicial, em Bancos e nos gráficos), para usar o app em público. Clique de novo para mostrar.
- **Ações:** **Adicionar Transação**, **Importar**, **Exportar** e a busca do extrato.
- **Ao lado do extrato:** os **gastos do mês** por categoria (com a porcentagem de cada uma) e o saldo de cada banco.

## Modo escuro

O botão da **lua**, na barra superior, liga o modo escuro, que é mais confortável à noite. O do **sol** volta ao claro. No celular, ele fica em **Mais**.

O modo escuro e o "esconder valores" ficam guardados **neste aparelho** e valem para todas as contas dele. Em outro computador ou celular, você escolhe de novo.

---

# 4. Transações

## Adicionar

1. Clique em **Adicionar Transação**.
2. Escolha o **tipo** nos dois botões do alto: **Despesa** (já vem marcada, porque é o mais comum) ou **Receita**.
3. Preencha **Valor**, **Descrição**, **Data**, **Categoria**, **Banco** (opcional; **Nenhum (sem banco)** se não quiser) e **Status** (efetuada ou pendente).
   - O valor pode ser digitado como se escreve no Brasil: `1.250,00`, `1250,5` ou `45,90`. O ponto como decimal (`45.90`) também vale.
4. Clique em **Salvar Transação**.

## Editar, marcar como pendente e excluir

Cada transação do extrato mostra o ícone da categoria, a descrição, a data, a categoria e o banco. As pendentes têm o aviso **Pendente**. À direita, ficam:

- o **lápis**, para editar qualquer campo, inclusive o tipo, o status e o banco (escolha **Nenhum (sem banco)** para tirar o banco);
- o **interruptor**, para alternar entre efetuada e pendente;
- a **lixeira**, para excluir (o aplicativo pede confirmação).

---

# 5. Extrato: busca, filtros e período

- **Busca:** digite no campo acima da lista para procurar pela descrição, pela categoria ou pelo banco (acentos e maiúsculas não importam).
- **Filtrar:** escolha status, banco, categoria e um período (**De** e **Até**; pode usar só um dos dois).
- O contador mostra quantas transações aparecem, por exemplo "3 de 12 item(s)". **Limpar filtros e busca** volta a mostrar tudo.

---

# 6. Bancos

Em **Meus Bancos**:

- **Novo Banco:** informe o nome e o saldo inicial (quanto havia no banco quando você começou a usar o app; pode ser 0 ou negativo), como `1.250,00`.
- **Lápis:** muda o nome e o saldo inicial.
- **Interruptor:** ativa ou desativa o banco. Um banco inativo não entra no saldo total.
- **Lixeira:** exclui o banco. Se ele tiver transações, você escolhe se elas vão para outro banco ou ficam sem banco.

Cada banco mostra o **Saldo Atual**: o saldo inicial mais as transações efetuadas nele.

---

# 7. Categorias

Em **Categorias**, crie categorias próprias (por exemplo, Pets ou Viagem), além das 8 padrão. As próprias podem ser **renomeadas** e **excluídas**; se uma categoria em uso for excluída, você escolhe para qual categoria as transações vão. As categorias padrão não podem ser alteradas.

---

# 8. Gráficos

Em **Gráficos**, escolha o **tipo** (barras, linha ou pizza) e o **período**:

- **Barras:** receitas e despesas de cada dia.
- **Linha:** receitas e despesas acumuladas no período.
- **Pizza:** despesas por categoria, com a porcentagem e o valor de cada uma. Com mais de 8 categorias, as menores aparecem juntas em **Outros**.

Só as transações efetuadas entram nos gráficos. **Exportar PDF** salva o gráfico com o período analisado.

---

# 9. Importar um arquivo CSV

1. No extrato, clique em **Importar** e escolha o arquivo `.csv` (pode ser o extrato do seu banco ou uma planilha salva como CSV).
2. **Revisar dados:** confira as transações encontradas. Linhas com valor ou data que não puderam ser lidos aparecem numa lista, com o número da linha.
3. **Conciliação:** complete o que faltar (descrição, tipo ou categoria). Em **Preencher as que faltam**, você escolhe um tipo e uma categoria e clica em **Aplicar**: eles vão para todas as linhas que estavam sem tipo ou sem categoria. Valor **positivo** sem tipo fica para você decidir: no extrato da conta costuma ser receita; na fatura do cartão, é despesa.
4. **Banco:** escolha o banco das transações (opcional).
5. **Confirmar:** o aplicativo avisa se alguma transação **já existe** (mesma data, valor, tipo, banco e descrição); ela é ignorada, a menos que você marque **Importar mesmo assim**.

O arquivo é aceito em português ou inglês, com valores como `1.234,56` ou `-50,00` (valor negativo é despesa) e datas como `15/02/2026`. A categoria pode vir pelo nome. Se alguma linha tiver problema, **nada é gravado** até você corrigir.

---

# 10. Exportar o extrato (PDF ou CSV)

1. No extrato, clique em **Exportar**.
2. Escolha o **formato** e o **período** (o botão **Todo o período** vai da transação mais antiga à mais recente).
3. Clique em **Exportar**.

A busca e os filtros do extrato também valem para o arquivo. O CSV abre direto no Excel e no LibreOffice em português, e pode ser importado de volta no aplicativo.

---

# 11. Backup e restauração

Em **Backup**:

- **Fazer backup:** salva num arquivo as suas transações, bancos e categorias próprias. Guarde-o num lugar seguro (um pen drive ou uma nuvem): quem tiver o arquivo consegue ver os seus dados.
- **Restaurar backup:** escolha o arquivo; o aplicativo mostra o que ele contém e pede confirmação antes de **substituir** os seus dados atuais. Antes de restaurar, ele guarda sozinho uma cópia de segurança.

O backup também é um jeito de levar os seus dados para outro computador (o outro é a sincronização, seção 12).

---

# 12. Sincronização entre computadores

Em **Sincronização** (botão no topo da tela inicial), você usa os mesmos dados em mais de um computador. É grátis e opcional: sem conectar, nada sai do seu computador.

- **Criar conta na nuvem:** digite um e-mail e uma senha (ao menos 8 caracteres, com letras e números) e clique em **Criar conta na nuvem**. Os dados deste computador são enviados para a nuvem.
- **No outro computador:** entre no app com a conta dele, abra **Sincronização** e clique em **Entrar** com o mesmo e-mail e a mesma senha da nuvem. Os dados dos dois computadores **se juntam**.
- **Depois disso, é automático:** o app sincroniza ao abrir, alguns segundos depois de cada alteração e a cada 5 minutos. Também há o botão **Sincronizar agora**.
- **Sem internet**, tudo continua funcionando no computador; as alterações vão para a nuvem quando a conexão voltar.
- **Se a mesma transação for alterada nos dois computadores**, vale a alteração feita por último. Uma transação excluída num computador fica excluída nos dois.

⚠️ **Guarde bem a senha da nuvem.** A nuvem não envia e-mails, então não existe "esqueci a senha". Se esquecer, crie outra conta e use **Reenviar tudo para a nuvem**: nada se perde, porque os dados estão no seu computador.

Outras opções, com a conta conectada:

- **Trocar senha da nuvem:** pede a senha atual e a nova.
- **Reenviar tudo para a nuvem:** manda de novo todos os dados deste computador. Use se a nuvem tiver perdido dados ou se você criou outra conta. Nada fica duplicado.
- **Desconectar:** para a sincronização. Os dados continuam no computador.

Se aparecer **"Este e-mail já tem conta na nuvem"** e não foi você quem a criou, fale com a equipe do app.

---

## Excluir a conta da nuvem

Na tela **Sincronização**, em **Excluir a conta**, você apaga para sempre a conta da nuvem e todos os dados guardados nela. O app pede a **senha da nuvem** e que você marque "Entendo que não dá para desfazer".

- **No computador:** os dados deste computador continuam aqui, e a sincronização para. Se um dia você criar outra conta da nuvem, tudo sobe de novo.
- **No navegador:** a conta do app é a da nuvem. Os dados do navegador também são apagados, e você sai do app.
- As cópias de segurança da nuvem que ainda tiverem os seus dados somem em até 30 dias.

---

# 13. Versão web (no navegador)

O app também abre num navegador, no computador ou no celular: **https://teogenes18.github.io/Sistema_gerencia_financas/app/**. O site do app, com as novidades e os downloads, fica em https://teogenes18.github.io/Sistema_gerencia_financas/

- **Entrar:** use o e-mail e a senha da **conta da nuvem**, a mesma da seção 12. Na web, ela é a sua conta do app. Quem ainda não tem pode clicar em **Cadastre-se**.
- **Os mesmos dados:** o que você lança na web aparece nos seus computadores, e o que lança neles aparece na web.
- **Continuar conectado neste aparelho:** a caixa da tela de entrar vem marcada. Com ela, o app abre direto nas próximas vezes, sem pedir a senha, e **até sem internet**: você vê e lança as transações, e elas vão para a nuvem quando a conexão voltar. Num computador emprestado ou compartilhado, **desmarque** a caixa: aí o login só vale enquanto a página estiver aberta. Se a conta for excluída em outro aparelho, o login guardado deixa de valer.
- **Sem internet**, a página continua funcionando, e as alterações vão para a nuvem quando a conexão voltar. Para entrar com a senha (sem o login guardado), precisa de internet.
- **Sair:** use **Sair** na tela inicial, principalmente num computador que não é seu. O login guardado é esquecido, os seus dados são apagados do navegador, e continuam na nuvem e nos seus computadores. Se ainda houver alterações sem enviar (sem internet), elas ficam guardadas no navegador até você entrar de novo, e o app avisa.
- **Backup**, na web, baixa o arquivo pelo navegador, e a restauração pede que você escolha o arquivo.

## No celular

No celular (no navegador ou no app Android), as telas se ajustam ao tamanho da tela:

- **Barra embaixo:** Início, Bancos, Categorias, Gráficos e **Mais** (Sincronização, Backup, modo escuro e Sair).
- **Botão "+"**, acima da barra, para lançar uma transação. As janelas de lançar e editar ocupam a tela inteira, e o campo **Valor** abre o teclado numérico.
- **No extrato:**
  - **toque** numa transação para editá-la;
  - **deslize para a esquerda** para excluí-la (o app sempre pede confirmação);
  - o botão **⋮** de cada linha tem as mesmas ações, para quem preferir não usar gestos: Editar, Marcar como pendente/efetuada e Excluir.
- No app Android, o botão **voltar** do celular volta para a tela anterior.
- Com o celular deitado, ou num tablet, aparecem as telas de computador.

---

# 14. Segurança e privacidade

- Os dados ficam **no seu computador**, em `%APPDATA%\gerencia-financas\data`, e funcionam sem internet. Só vão para a nuvem se você conectar a sincronização (seção 12); aí viajam por conexão segura, e só a sua conta tem acesso a eles.
- O login da nuvem também fica no computador, protegido pela sua conta do Windows.
- O arquivo dos dados é **criptografado**. A chave fica protegida pela sua conta do Windows: sem ela, o arquivo não abre.
- ⚠️ Se a conta do Windows for recriada ou você trocar de computador, a chave não vem junto. Por isso, **faça backups com frequência** (seção 11).

---

# 15. Ajuda e sugestões

Encontrou um problema ou tem uma ideia? Clique no ícone de **interrogação** na barra de cima (no celular, em **Mais → Ajuda e sugestões**):

- **Encontrei um problema** e **Tenho uma sugestão** abrem os formulários no GitHub, que pedem uma conta lá. O que você escreve fica público: não coloque senhas nem dados pessoais.
- **Escrever para a equipe** abre o seu programa de e-mail, para **contato.gerenciadorfinancas@gmail.com**. Use para assuntos privados, como pedir a exclusão da sua conta da nuvem.
- **Manual de uso** abre este manual.

---

# 16. Acessibilidade

- Todas as telas podem ser usadas pelo **teclado**: Tab avança, Shift+Tab volta, Enter confirma e Esc fecha as janelas.
- Botões e interruptores têm nomes descritivos para **leitores de tela** (por exemplo, "Excluir Mercado").
- No celular, todo gesto tem um botão que faz o mesmo (o **⋮** de cada transação), e os botões têm tamanho bom para o dedo (ao menos 48 px).
- As cores têm **contraste** suficiente para leitura, nos modos claro e escuro (um teste confere cada combinação de cores).
- Os botões de olho (**Mostrar senha** e **Esconder valores**) têm nome para leitores de tela e informam se estão ligados.
- Nos gráficos, as cores foram escolhidas para quem tem daltonismo, e a identificação não depende só da cor: há legenda com nomes e valores, linha tracejada e barras com hachura nas despesas.
