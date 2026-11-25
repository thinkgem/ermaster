

/* Create Tables */

-- 测试数据
CREATE TABLE [test_data]
(
	[id] text NOT NULL,
	[test_input] text,
	[test_textarea] text,
	[test_select] text,
	[test_select_multiple] text,
	[test_radio] text,
	[test_checkbox] text,
	[test_date] none,
	[test_datetime] none,
	[test_user_code] text,
	[test_office_code] text,
	[test_area_code] text,
	[test_area_name] text,
	[status] text DEFAULT '0' NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	PRIMARY KEY ([id])
);


-- 测试数据子表
CREATE TABLE [test_data_child]
(
	[id] text NOT NULL,
	[test_sort] integer,
	[test_data_id] text NOT NULL,
	[test_input] text,
	[test_textarea] text,
	[test_select] text,
	[test_select_multiple] text,
	[test_radio] text,
	[test_checkbox] text,
	[test_date] none,
	[test_datetime] none,
	[test_user_code] text,
	[test_office_code] text,
	[test_area_code] text,
	[test_area_name] text,
	PRIMARY KEY ([id]),
	FOREIGN KEY ([test_data_id])
	REFERENCES [test_data] ([id])
);


-- 测试树表
CREATE TABLE [test_tree]
(
	[tree_code] text NOT NULL,
	[parent_code] text NOT NULL,
	[parent_codes] text NOT NULL,
	[tree_sort] numeric NOT NULL,
	[tree_sorts] text NOT NULL,
	[tree_leaf] text NOT NULL,
	[tree_level] numeric NOT NULL,
	[tree_names] text NOT NULL,
	[tree_name] text NOT NULL,
	[status] text DEFAULT '0' NOT NULL,
	[create_by] text NOT NULL,
	[create_date] none NOT NULL,
	[update_by] text NOT NULL,
	[update_date] none NOT NULL,
	[remarks] text,
	PRIMARY KEY ([tree_code])
);



