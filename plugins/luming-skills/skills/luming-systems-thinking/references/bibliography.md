# 系统思维的理论来源与阅读指引

这项技能吸收了一般系统论、控制论、系统动力学、软系统方法论、系统工程和软件设计等领域的成果。它将这些研究传统中的概念与方法用于软件设计。下面给出可回查的阅读线索，以及每个理论能帮助设计者回答的问题。对具体软件的推导需要另行检验。

## 从现实要求到软件规格

Pamela Zave 与 Michael Jackson 在 [Four Dark Corners of Requirements Engineering](https://www.fceia.unr.edu.ar/asist/zave00.pdf#page=24) 中区分环境中希望成立的要求、实际成立的领域知识和软件能实现的规格。可从第 5 节读起，沿银行取款例子追问，机器能依据哪些双方可观察的现象履行要求。取款请求、账户状态与实际支付各由谁控制，决定了哪些内容可以写进软件规格。

从系统层面分配职责时，可对照 NASA 的[运行构想与相关方期望](https://www.nasa.gov/reference/4-1-stakeholder-expectations-definition/)、[人与系统的功能分配](https://www.nasa.gov/reference/4-2-technical-requirements-definition/)及[逻辑分解](https://www.nasa.gov/reference/4-3-logical-decomposition/)。在当前项目上，试着把最有争议的一项职责改由人、设备或软件承担，逐项核对所需信息、行动权限、时间和代价。这是应用练习。

## 为什么用成对案例

Schwartz 与 Martin 的[对照案例研究](https://aaalab.stanford.edu/assets/papers/2004/Inventing_to_prepare_for_future_learning.pdf#page=8)通过比较不同数据分布帮助学生发现影响判断的特征。Loewenstein、Thompson 与 Gentner 的[类比编码研究](https://pubmed.ncbi.nlm.nih.gov/10682201/)讨论比较具有相同关系的谈判案例与知识迁移。美国国家研究委员会的[学习与迁移](https://www.nationalacademies.org/read/9853/chapter/6)说明了学习情境与迁移的关系。

把它用在本技能里，可以先保留目标、只改一个前提，再换到陌生行业，看同一条关系还能否指导决策。上述教育研究没有直接验证 Agent 的技能表现。是否有效要用未见案例另测。

## 不变量与活性

Lamport 的 PlusCal 教程分别用[可达状态上的不变量](https://lamport.azurewebsites.net/tla/tutorial/session6.html)和[终止、活性与无饥饿](https://lamport.azurewebsites.net/tla/tutorial/session9.html)讲解两类判断。研究一次取消操作时，可以同时问「结束记录还在时，旧消息能否把运行改回执行中」和「满足调度与环境前提时，请求能否最终得到确定结果」。具体建模见[动态行为与反馈](dynamics-and-feedback.md)。

## 从哪里开始读

| 你正在研究的问题 | 推荐起点 |
| --- | --- |
| 什么是系统？一个系统怎样构成？ | Bertalanffy、Simon |
| 为什么局部行为会产生出乎预料的整体结果？ | Meadows、Holland |
| 怎样认识并影响系统的状态和行为？ | Wiener、Ashby、Åström 与 Murray、NIST |
| 怎样研究尚未形成共识的复杂问题？ | Checkland、Senge |
| 信息与协作怎样影响系统的能力？ | Shannon、Malone 与 Crowston |
| 怎样从系统原理走向软件职责、架构与交互？ | NASA、Parnas、Ousterhout、Norman |

按眼前问题选择阅读。需要严格的数学结论时，核对模型假设、定义与证明。使用某种理论进行跨领域类比时，交代哪些关系能够对应，再用实际场景检验推论。

## 一、系统的本质与组织

### Ludwig von Bertalanffy · 一般系统论

《General System Theory: Foundations, Development, Applications》（1968），重点阅读系统概念（The System Concept）及开放系统有关的论述。

Bertalanffy 将系统理解为相互联系的要素，并研究它与环境的关系。当我们研究一个团队时，既要考虑成员的能力，也要研究成员怎样相互影响。改变成员之间的关系，可能比改变单个成员的能力更直接地改变团队表现。

他的一般系统论还启发跨学科研究。只有不同对象保留了相关关系与适用条件，才有理由将一个领域中的模型迁移到另一个领域。生物系统的开放性定义涉及物质交换，迁移到软件时应明确软件的环境交换具体指什么。

阅读出处见[General System Theory（1968）选段](https://panarchy.org/vonbertalanffy/systems.1968.html)、[An Outline of General System Theory（1950），原始论文书目](https://www.journals.uchicago.edu/doi/10.1093/bjps/I.2.134)。

### Herbert A. Simon · 人造系统与层次结构

《The Sciences of the Artificial》第三版（1996），第 1 章讨论人工制品与内外环境，第 5 章研究设计，第 8 章讨论复杂性与层次结构。

Simon 的研究帮助设计者理解人工制品如何连接内部机制与外部环境，以实现预期目的。软件某一部分的合理性，取决于它需要适应的环境以及它应该产生的行为。研究层次及近可分解性（near decomposability），可以进一步判断哪些相互作用紧密到需要一起设计，哪些能够通过有限接口协调。

近可分解性取决于实际的相互作用及时间尺度。共享状态和强依赖可能使看似独立的组成部分无法独立处理。

阅读出处见[MIT Press 出版说明](https://mitpress.mit.edu/9780262537537/the-sciences-of-the-artificial/)、[第三版原文，Cornell 托管](https://arl.human.cornell.edu/linked%20docs/Simon_Sciences_of_the_Artificial.pdf)。

## 二、控制、反馈与测量

### Norbert Wiener · 控制论

《Cybernetics: Or Control and Communication in the Animal and the Machine》（1948，1961 年第二版），重点研究反馈（feedback）与通信的关系。

在调节系统中，来自系统的测量信息参与后续行动，行动又改变后续的测量结果。设计硬件在环测试时要识别负责改变环境状态的主体、被测对象和反馈信号。设计团队协作时，可借此区分交付结果如何参与复核，以及复核怎样决定下一轮行动。

机械控制、神经活动和组织协作使用的机制、时间尺度及行为规律各不相同，跨领域模型需要逐项说明这些差异。

阅读出处见[MIT Press 第二版再版说明](https://mitpress.mit.edu/9780262537841/cybernetics-or-control-and-communication-in-the-animal-and-the-machine/)。

### W. Ross Ashby · 黑盒与必要多样性

《An Introduction to Cybernetics》（1956），第 6 章讨论黑盒（black box），第 11 章讨论必要多样性（requisite variety），第 12 章讨论利用误差进行调节的机制。

黑盒分析从外部可获得的输入与输出开始。必要多样性定律讨论扰动、调节行为和结果之间的约束关系。应用到软件时，可以追问系统能否区分需要不同处置的异常，以及不同异常能否得到有效处理。

必要多样性的形式化结论需要定义扰动、调节和结果的取值集合及关系，不能直接转化为需要增加多少按钮、Agent 或服务的结论。

阅读出处见[Ashby 原书全文与章目，Principia Cybernetica 授权电子版](https://pespmc1.vub.ac.be/ASHBBOOK.html)。

### Karl J. Åström 与 Richard M. Murray · 动态系统与反馈设计

《Feedback Systems: An Introduction for Scientists and Engineers》，第一版（2008）第 6 章第 1 节论可达性（reachability），第 7 章第 1 节论可观测性（observability），第二版继续使用状态空间方法研究反馈设计。

状态空间模型刻画系统状态、输入和输出随时间的关系。可达性研究通过选择输入能够使系统到达哪些状态。可观测性研究如何由外部观测推断内部状态。设计软件时可以借此追问，人能否依据现有界面信息区分真实状态，以及操作能否使系统进入需要的状态。

这些术语在控制理论中有严格的数学含义。对团队、编辑器等软件的定性分析只能作为类比，数学性质需要明确的动态模型及相应证明。

阅读出处见[Princeton University Press 第二版说明](https://press.princeton.edu/books/hardcover/9780691193984/feedback-systems)、[2008 年版全文及章目，Iowa State University 托管](https://faculty.sites.iastate.edu/tesfatsi/archive/tesfatsi/FeedbackSystems.AstromMurray.pdf)。

### NIST · 测量过程与不确定度

NIST 的《Measurement Uncertainty》及《NIST/SEMATECH Engineering Statistics Handbook》第 2 章（Measurement Process Characterization）讨论测量、校准和测量过程的特性，包括重复性、复现性和不确定度。

在测量系统中，读到的数据是关于目标量的观测结果。它依赖测量方法、参考标准及实际条件。判断电池管理系统的电流保护、软件性能或实验效果之前，先明确要测量的量、仪器或观测方式、测试条件、误差来源及判断标准。

对物理量的测量不确定度有相应的计量规范。主观评价和软件行为证据也有局限，但应采用符合各自特点的验证办法。

阅读出处见[NIST Measurement Uncertainty](https://www.nist.gov/itl/sed/topic-areas/measurement-uncertainty)、[NIST/SEMATECH Engineering Statistics Handbook 第 2 章](https://www.nist.gov/publications/nistsematech-engineering-statistics-handbook-chapter-2-measurement-process)。

## 三、时间、因果关系与复杂性

### Donella H. Meadows · 系统动力学与杠杆点

《Thinking in Systems: A Primer》（2008）及原文《Leverage Points: Places to Intervene in a System》（1999），关注存量（stock）、流量（flow）、反馈回路、延迟、信息流、规则和系统目标。

例如，团队的待处理任务数是一个存量，新增和完成任务的速率决定它如何变化。当增加成员同时增加协调负担时，团队吞吐量的变化可能延迟显现。Meadows 的分析还启发设计者研究是否可以通过改变信息获取方式、协调规则或目标来减少这种负担。

杠杆点需要结合具体系统判断。改动系统目标的影响可能很大，也可能失去原有价值。因果回路的方向与强度应通过数据、实验及实际运行观察检验。

阅读出处见[Thinking in Systems 阅读材料，The Donella Meadows Project](https://donellameadows.org/systems-thinking-resources/)、[Leverage Points 原文](https://donellameadows.org/archives/leverage-points-places-to-intervene-in-a-system/)。

### John H. Holland · 复杂适应系统

《Complex Adaptive Systems》（1992），载于 Daedalus 121(1)，第 17–30 页。扩展阅读 SEBoK 的 Emergence and Complexity 条目，了解非线性、涌现、自组织及适应性。

当主体能独立作出选择并适应环境时，多个主体的相互作用可能产生难以仅通过个体行为推断的整体结果。多 Agent 协作是可以研究这种机制的一个候选场景，例如成员各自高效时，成果合并后的依赖冲突仍可能导致整体失败。

需要先识别主体具备的适应机制、相互作用规则和可观察的整体行为。具体论文全文受访问条件限制，这里只提供书目和可阅读的权威概念条目。

阅读出处见[Holland 原始论文书目](https://www.jstor.org/stable/20025416)、[SEBoK — Emergence and Complexity](https://sebokwiki.org/wiki/Emergence_and_Complexity)。

## 四、问题情境、组织与学习

### Peter Checkland · 软系统方法论

《Systems Thinking, Systems Practice》（1981）及《Soft Systems Methodology: A Thirty Year Retrospective》（2000）。下方的同题会议材料发表于 1999 年，仅作阅读线索。

软系统方法论（Soft Systems Methodology, SSM）关注复杂的人类活动情境。通过丰富图（rich picture）表达参与者、利益、事实和冲突，再用根定义（root definition）及活动模型描述某一视角下的有目的活动，并将模型带回现实讨论。

如果不同团队成员对所谓的「任务完成」有不同理解，先识别各方想达成的结果和判断标准再选择软件设计。SSM 中的活动模型可以用来学习和讨论，活动本身是否必要、设计是否可实施还需现实检验。

阅读出处见[Checkland 1999 年同题会议摘要](https://proceedings.systemdynamics.org/1999/PAPERS/KEYNOTE3.PDF#page=1)、[Open University — Rich pictures](https://www.open.edu/openlearn/science-maths-technology/engineering-technology/rich-pictures)、[Open University — Models as part of systems work，第 2.4 节](https://www.open.edu/openlearn/mod/oucontent/view.php?id=3474&section=2.4)。

### Peter Senge · 学习型组织

《The Fifth Discipline: The Art and Practice of the Learning Organization》（1990）研究组织学习，尤其关注通过系统思维理解组织问题以及成员如何共同学习。

设计团队协作软件时，研究过去的决策和行动如何形成组织经验，以及这些经验怎样影响下一次工作。任务记录是否有用，要看后续的成员能否找到它、理解其产生条件并据此行动。人的学习动机和组织文化也会影响知识的使用，记录工具本身无法确保组织完成学习。

阅读出处见[Penguin 出版说明](https://www.penguin.co.uk/books/391744/the-fifth-discipline-the-art-and-practice-of-the-learning-organization-by-senge-peter/9781905211203)。

## 五、信息与协调

### Claude E. Shannon · 信息论

《A Mathematical Theory of Communication》（1948），载于 Bell System Technical Journal 27，第 379–423、623–656 页。先阅读导论中的通信模型，再按需研究信息源、信道、噪声与编码。

用通信中的发送、传输和接收关系审视软件中的信息流，可以区分原始数据、传输后的信号以及接收者如何使用信息。信息论中的熵用于形式化研究随机变量的不确定性。衡量任务交付的质量、人的理解或一段文档的语义价值时，需要其他评价标准。

阅读出处见[Shannon 原文，Harvard 托管](https://people.math.harvard.edu/~ctm/home/text/others/shannon/entropy/entropy.pdf)。

### Thomas W. Malone 与 Kevin Crowston · 协调理论

《The Interdisciplinary Study of Coordination》（1994），载于 ACM Computing Surveys 26(1)，第 87–119 页。第 2 节分析活动之间的依赖与协调过程，第 3 节讨论组织、协作工具及分布式系统中的应用。

研究协作软件时，将协调定义为对活动之间依赖关系的管理。不同成员共用同一资源、一个成果成为另一个任务的输入、多个操作必须同时发生，这些关系要求不同的协调机制。

例如，两个 Agent 各自完成互不依赖的调查时可以并行执行。若一个 Agent 依赖另一方尚未形成的接口契约，则应明确交接与变化怎样被传播。只有查明实际依赖，才能判断调度、资源管理或交换信息是否值得。

阅读出处见[Malone 与 Crowston 原始论文，作者托管](https://crowston.syr.edu/sites/crowston.syr.edu/files/acmcs94.pdf)。

## 六、从系统研究到软件设计

### NASA · 系统工程

《NASA Systems Engineering Handbook》（NASA/SP-2016-6105 Rev. 2），第 4 章系统设计过程，第 5 章产品实现，第 2.4 节辨析 Verification 与 Validation。

从利益相关方期望推导技术需求，经过逻辑分解（logical decomposition），将需求分配到不同系统元素，再形成和比较设计方案。Verification 关注是否符合已确定的要求，Validation 关注真实用途是否能够得到满足。分别为两类判断取得证据，可以发现所有子功能均通过检查、整体使用结果仍有偏差的问题。

NASA 的工程过程服务于航天项目，实施强度应根据风险和规模调整。软件小功能适合采用其设计推导和验证思想，再选择轻量的证据及记录方式。

阅读出处见[NASA — System Design Processes](https://www.nasa.gov/reference/4-0-system-design-processes/)、[NASA — Fundamentals of Systems Engineering](https://www.nasa.gov/reference/2-0-fundamentals-of-systems-engineering/)。

比较方案时可以核对 NASA 的[权衡研究](https://www.nasa.gov/reference/4-4-design-solution-definition/)，验收时区分[符合性验证](https://www.nasa.gov/reference/5-3-product-verification/)与[有效性确认](https://www.nasa.gov/reference/5-4-product-validation/)。

### David L. Parnas · 模块分解与信息隐藏

《On the Criteria To Be Used in Decomposing Systems into Modules》（1972），载于 Communications of the ACM 15(12)，第 1053–1058 页。

论文以 KWIC 索引为例比较不同模块分解方案。根据设计决策及其变化安排模块边界，利用信息隐藏（information hiding）控制局部变化带来的影响。

已经理解了系统职责之后，可以用同一次需求变更检验不同的软件分工。哪些设计决策需要共同改变？改动时需要多少模块配合？如果信息隐藏使调用更昂贵或无法满足必要的实时约束，也应将代价纳入比较。

阅读出处见[Parnas 原始论文，香港科技大学托管](https://cse.hkust.edu.hk/~charlesz/comp610/paper/p1053-parnas.pdf)。

### John Ousterhout · 软件设计与复杂性

《A Philosophy of Software Design》第二版（2021），尤其关注第 6 章讨论通用性与深模块之间的关系，以及新增章节 Decide What Matters。

从系统能力到软件结构的推导会形成模块候选。接口所要求的认知和使用成本、模块能为调用方隐藏多少内部复杂性，决定了分解是否值得。通过真实调用场景检验是否能够合并重复操作或减少特殊分支。只有具备共同约束和使用方式的行为才适合抽到同一接口。

阅读出处见[Ousterhout 的 Stanford 页面及第二版更新说明](https://web.stanford.edu/~ouster/cgi-bin/book.php)。

### Donald A. Norman · 以人为中心的设计

《The Design of Everyday Things》修订版（2013），第 1 章讨论交互原理和概念模型，第 2 章讨论行为的七个阶段（seven stages of action）、执行鸿沟（gulf of execution）和评估鸿沟（gulf of evaluation），第 4 章讨论约束、可发现性及反馈。

将人视为系统中的行动者。分析一个操作时，研究他如何形成目标、找到并执行操作、感知系统变化以及判断目标是否达成。例如，按钮显示「成功」之后，使用者是否能从这份信息判断接下来可以做什么？如果不能，就需要回到人的工作情境理解信息的含义。

行为模型能够指导交互分析。实际界面是否容易理解，还应在目标用户、实际任务和真实状态下检验。

阅读出处见[Norman 作者网站，修订版完整章目](https://jnd.org/books/the-design-of-everyday-things-revised-and-expanded-edition/)。
