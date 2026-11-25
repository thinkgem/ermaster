
/* Drop Indexes */

DROP INDEX [idx_test_tree_code] ON [test_tree];



/* Drop Views */

DROP VIEW [v_test_tree];



/* Drop Tables */

IF OBJECT_ID('[test_data_child]') IS NOT NULL DROP TABLE [test_data_child];
IF OBJECT_ID('[test_data]') IS NOT NULL DROP TABLE [test_data];
IF OBJECT_ID('[test_tree]') IS NOT NULL DROP TABLE [test_tree];
IF OBJECT_ID('[TEST_UPPER]') IS NOT NULL DROP TABLE [TEST_UPPER];



/* Drop Sequences */

DROP SEQUENCE [seq_test];
DROP SEQUENCE [s1.seq_nocache];




/* Create Sequences */

-- 测试序列
CREATE SEQUENCE [seq_test] INCREMENT BY 1 MINVALUE 10 MAXVALUE 99999 START WITH 100 CACHE 20 CYCLE;
CREATE SEQUENCE [s1.seq_nocache] INCREMENT BY 5 NO CACHE;



/* Create Tables */

-- 测试数据
CREATE TABLE [test_data]
(
	-- 编号
	[id] varchar(64) NOT NULL,
	-- 单行文本
	[test_input] varchar(200),
	-- 多行文本
	[test_textarea] nvarchar(200),
	-- 下拉框
	[test_select] varchar(10),
	-- 下拉多选
	[test_select_multiple] varchar(200),
	-- 单选框
	[test_radio] varchar(10),
	-- 复选框
	[test_checkbox] varchar(200),
	-- 日期选择
	[test_date] datetime,
	-- 日期时间
	[test_datetime] datetime,
	-- 用户选择
	[test_user_code] varchar(64),
	-- 机构选择
	[test_office_code] varchar(64),
	-- 区域选择
	[test_area_code] varchar(64),
	-- 区域名称
	[test_area_name] nvarchar(100),
	-- 状态（0正常 1删除 2停用）
	[status] char(1) DEFAULT '0' NOT NULL,
	-- 创建者
	[create_by] varchar(64) NOT NULL,
	-- 创建时间
	[create_date] datetime NOT NULL,
	-- 更新者
	[update_by] varchar(64) NOT NULL,
	-- 更新时间
	[update_date] datetime NOT NULL,
	-- 备注信息
	[remarks] nvarchar(500),
	PRIMARY KEY ([id])
);


-- 测试数据子表
CREATE TABLE [test_data_child]
(
	-- 编号
	[id] varchar(64) NOT NULL,
	-- 排序号
	[test_sort] int IDENTITY (1000, 1),
	-- 父表主键
	[test_data_id] varchar(64) NOT NULL,
	-- 单行文本
	[test_input] varchar(200),
	-- 多行文本
	[test_textarea] nvarchar(200),
	-- 下拉框
	[test_select] varchar(10),
	-- 下拉多选
	[test_select_multiple] varchar(200),
	-- 单选框
	[test_radio] varchar(10),
	-- 复选框
	[test_checkbox] varchar(200),
	-- 日期选择
	[test_date] datetime,
	-- 日期时间
	[test_datetime] datetime,
	-- 用户选择
	[test_user_code] varchar(64),
	-- 机构选择
	[test_office_code] varchar(64),
	-- 区域选择
	[test_area_code] varchar(64),
	-- 区域名称
	[test_area_name] nvarchar(100),
	PRIMARY KEY ([id])
);


-- 测试树表
CREATE TABLE [test_tree]
(
	-- 节点编码
	[tree_code] varchar(64) NOT NULL,
	-- 父级编号
	[parent_code] varchar(64) NOT NULL,
	-- 所有父级编号
	[parent_codes] varchar(767) NOT NULL,
	-- 排序号（升序）
	[tree_sort] decimal(10) NOT NULL,
	-- 所有排序号
	[tree_sorts] varchar(767) NOT NULL,
	-- 是否最末级
	[tree_leaf] char(1) NOT NULL,
	-- 层次级别
	[tree_level] decimal(4) NOT NULL,
	-- 全节点名
	[tree_names] varchar(767) NOT NULL,
	-- 节点名称
	[tree_name] nvarchar(200) NOT NULL,
	-- 状态（0正常 1删除 2停用）
	[status] char(1) DEFAULT '0' NOT NULL,
	-- 创建者
	[create_by] varchar(64) NOT NULL,
	-- 创建时间
	[create_date] datetime NOT NULL,
	-- 更新者
	[update_by] varchar(64) NOT NULL,
	-- 更新时间
	[update_date] datetime NOT NULL,
	-- 备注信息
	[remarks] nvarchar(500),
	PRIMARY KEY ([tree_code])
);


-- 大写表
CREATE TABLE [TEST_UPPER]
(
	-- 主键
	[ID] varchar(64) NOT NULL,
	-- 名称
	[NAME] nvarchar(200) NOT NULL,
	PRIMARY KEY ([ID])
);



/* Create Foreign Keys */

ALTER TABLE [test_data_child]
	ADD FOREIGN KEY ([test_data_id])
	REFERENCES [test_data] ([id])
	ON UPDATE RESTRICT
	ON DELETE RESTRICT
;



/* Create Views */

-- 视图说明
CREATE VIEW [v_test_tree] AS [SELECT ID, NAME FROM TEST_TREE;];



/* Create Indexes */

-- 索引说明
CREATE UNIQUE INDEX [idx_test_tree_code] ON [test_tree] ([tree_code]);



